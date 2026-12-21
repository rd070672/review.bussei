"""Offline tests for the single message sent after a manual deployment."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
import slack_digest


HOME = """## トピック記事

### 2026年12月22日更新
- [翌日](topic/2612/next)

### 2026年12月21日更新
- [五番目](topic/2612/five)
- [四番目](topic/2612/four)
- [三番目](focus/field/three)
- [二番目](topic/2612/two)
- [最初の論文 A & B](topic/2606/2026-06-01_one)

### 2026年12月20日更新
- [前日](topic/2612/yesterday)
"""


class SlackDigestTests(unittest.TestCase):
    def test_includes_earlier_silent_posts_and_older_filenames_in_one_message(self):
        data = slack_digest.payload(HOME,'2026-12-20T15:00:00Z',['src/topic/2612/five.md'])
        text = data['text']
        self.assertFalse(data['unfurl_links'])
        self.assertIn('日時：2026-12-21',text)
        self.assertEqual(text.count('https://review.bussei.jp/'),5)
        self.assertEqual(text.count('論文-'),5)
        self.assertIn('論文-1\nタイトル：最初の論文 A &amp; B',text)
        self.assertIn('論文-5\nタイトル：五番目',text)
        self.assertNotIn('翌日',text)
        self.assertNotIn('前日',text)

    def test_midnight_and_duplicate_links(self):
        slug = 'topic/2612/five'
        repeated = HOME.replace(f'- [五番目]({slug})',f'- [五番目]({slug})\n- [重複](/{slug}.md)')
        data = slack_digest.payload(repeated,'2026-12-21T23:59:59+09:00',[f'src/{slug}.md'])
        self.assertEqual(data['text'].count('論文-'),5)
        data = slack_digest.payload(HOME,'2026-12-21T15:00:00Z',['src/topic/2612/next.md'])
        self.assertIn('日時：2026-12-22',data['text'])
        self.assertEqual(data['text'].count('論文-'),1)

    def test_no_cross_day_or_ordinary_update_notification(self):
        for added in ([], ['src/index.md'], ['src/topic/2612/yesterday.md']):
            with self.assertRaises(ValueError):
                slack_digest.payload(HOME,'2026-12-21T13:00:00+09:00',added)
