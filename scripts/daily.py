"""Publication logic shared by manual, foreground and Windows scheduled runs."""
import argparse
from contextlib import closing, contextmanager
from datetime import datetime, time, timedelta, timezone
import json
import sys
from time import sleep

import catalog
import collect
import publish

JST = timezone(timedelta(hours=9))
CONFIG = catalog.ROOT/'daily.json'
DAILY_LIMIT = 5


def now():
    return datetime.now(JST)


@contextmanager
def single_instance(name='watch.lock', *, skip_busy=False):
    # The OS releases this lock even if the console window is closed.
    with (catalog.DATABASE.parent/name).open('a+b') as lock:
        lock.seek(0)
        try:
            if sys.platform == 'win32':
                import msvcrt
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as err:
            if skip_busy:
                yield False
                return
            raise SystemExit('記事の処理または自動投稿の待機がすでに実行中です。') from err
        yield True


@contextmanager
def awake_during_work():
    """Prevent idle sleep during a job, without changing the user's power plan."""
    if sys.platform != 'win32':
        yield
        return
    import ctypes
    set_state = ctypes.windll.kernel32.SetThreadExecutionState
    set_state.argtypes = [ctypes.c_uint32]
    set_state.restype = ctypes.c_uint32
    continuous, system_required = 0x80000000, 0x00000001
    previous = set_state(continuous | system_required)
    if not previous:
        print('処理中の自動スリープ抑止を設定できませんでした。', file=sys.stderr)
    try:
        yield
    finally:
        if previous:
            set_state(continuous | previous)


def schedule(settings, today):
    slots = [datetime.combine(today, time.fromisoformat(settings[k]), tzinfo=JST)
             for k in ('prepare_jst','push_jst')]
    stop = settings['stop_jst']
    if stop == '24:00':
        slots.append(datetime.combine(today + timedelta(days=1), time.min, tzinfo=JST))
    else:
        slots.append(datetime.combine(today, time.fromisoformat(stop), tzinfo=JST))
    if not slots[0] <= slots[1] < slots[2]:
        raise ValueError('準備、push、終了の時刻を確認してください')
    return slots


def wait_until(deadline):
    remaining = (deadline - now()).total_seconds()
    if remaining <= 0:
        return
    if sys.platform != 'win32':
        return sleep(remaining)

    # A relative Windows timer pauses during system sleep. Use an absolute UTC
    # deadline so resuming during the posting window doesn't lose the morning.
    import _winapi
    import ctypes
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    kernel.CreateWaitableTimerW.restype = ctypes.c_void_p
    timer = kernel.CreateWaitableTimerW(None, False, None)
    if not timer:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        epoch = datetime(1601, 1, 1, tzinfo=timezone.utc)
        ticks = ctypes.c_longlong((deadline - epoch) // timedelta(microseconds=1) * 10)
        # No periodic timer and no request to wake the PC.
        if not kernel.SetWaitableTimer(ctypes.c_void_p(timer), ctypes.byref(ticks),
                                       0, None, None, False):
            raise ctypes.WinError(ctypes.get_last_error())
        # CPython's wait-any also listens for Ctrl+C on the main thread.
        _winapi.WaitForMultipleObjects([timer], False, _winapi.INFINITE)
    finally:
        _winapi.CloseHandle(timer)


def wait_for_next_check(settings, *, completed=None):
    current = now()
    start, _, end = schedule(settings, current.date())
    if completed == current.date():
        start += timedelta(days=1)
    elif start <= current < end:
        return sleep(45)
    elif current >= end:
        start += timedelta(days=1)
    wait_until(min(current + timedelta(hours=2), start))


def read_settings():
    s = json.loads(CONFIG.read_text('utf-8-sig'))
    if s.get('generator') != 'codex':
        raise ValueError('daily.json の generator に codex を指定してください')
    if s.get('daily_source') != collect.RECENT:
        raise ValueError('daily_source に cond-mat の先頭50件を指定してください')
    if type(s.get('auto_limit')) is not int or not 0 <= s['auto_limit'] <= DAILY_LIMIT:
        raise ValueError('auto_limit は0〜5の整数で指定してください（0は手動のみ）')
    schedule(s,now().date())
    return s


def finalize(db, item, deadline):
    if now() >= deadline:
        raise TimeoutError('公開終了時刻を過ぎました')
    publish.push(item['git_sha'])
    with db:
        db.execute("UPDATE articles SET status='pushed' WHERE path=?", (item['path'],))
        db.execute("""UPDATE runs SET state='pushed',finished_at=?,message=NULL
                      WHERE article=? AND state='committed'""", (now().isoformat(),item['path']))


def delivery_counts(db, day):
    """Keep the saved draw number separate from the number of deliveries."""
    runs = db.execute("""SELECT article,automatic FROM runs WHERE state='pushed'
                         AND substr(finished_at,1,10)=?""", (day,)).fetchall()
    # Some manually published topics have a Git delivery but no run. Only
    # reconcile the publisher's explicit subjects, never regular site edits.
    extras = {row[0] for row in db.execute("""
        SELECT path FROM articles a WHERE status='pushed' AND article_date=?
        AND NOT EXISTS (SELECT 1 FROM runs WHERE article=a.path AND state='pushed')
    """, (day,))}
    automatic = sum(row['automatic'] or 0 for row in runs)
    legacy = {row['article'] for row in runs if row['automatic'] is None and row['article']}
    missing = 0
    if (extras or legacy) and (publish.ROOT/'.git').exists():
        subjects = set(publish.git('log', '--format=%s', '--since='+day+'T00:00:00+09:00',
                                   '--until='+day+'T23:59:59+09:00',
                                   'refs/remotes/origin/main').splitlines())
        for path in extras | legacy:
            stem = path.rsplit('/',1)[-1].removesuffix('.md')
            auto = 'Auto-publish arXiv topic '+stem in subjects
            if auto:
                automatic += 1
            if path in extras and (auto or 'Publish arXiv topic '+stem in subjects):
                missing += 1
    return len(runs), len(runs) + missing, automatic


def run_day(db, settings, *, immediate=False, notify=None):
    started = now()
    if not immediate and settings['auto_limit'] == 0:
        return started.date()
    start, target, end = schedule(settings,started.date())
    if immediate:
        # Use the same daily draw and retry rules, without waiting for the watch window.
        target = started
        end = datetime.combine(started.date()+timedelta(days=1),time.min,tzinfo=JST)
    elif not start <= started < end:
        return
    day = started.date().isoformat()
    # Count successful deliveries on the JST date, including retries from yesterday.
    catalog.sync_published(db, publish.ROOT)
    drawn, sent, automatic = delivery_counts(db, day)
    if sent >= DAILY_LIMIT:
        if immediate:
            print(f'本日は上限の{DAILY_LIMIT}本を送信済みです。日本時間の翌日0時にリセットします。')
        return started.date()
    if not immediate and automatic >= settings['auto_limit']:
        return started.date()
    slot = drawn + 1
    pending = db.execute("SELECT * FROM articles WHERE status='committed'").fetchone()
    if pending:
        if started >= target:
            finalize(db,pending,end)
            print(f'保留中の記事をGitHubへ送信しました（本日{sent+1}/{DAILY_LIMIT}本）',pending['git_sha'],flush=True)
        return
    # A successful manual retry releases the block on that draw.
    if not immediate and db.execute("""SELECT 1 FROM runs WHERE state IN ('empty','needs_review')
            AND substr(started_at,1,10)=?
            AND id > coalesce((SELECT max(id) FROM runs WHERE state='pushed'
                               AND substr(finished_at,1,10)=?),0)""", (day,day)).fetchone():
        return started.date()
    # An explicit choice overrides an existing one-off request for this draw.
    notice = publish.ROOT / 'data' / f'notify-slack-{day}-{slot}.once'
    notify_once = immediate and (notice.is_file() if notify is None else notify)
    if immediate:
        print(f'公開成功後、{day}の更新記事をまとめてSlackに1通送信します。' if notify_once else
              '今回の手動投稿はSlackに通知しません。', flush=True)
    query = settings['daily_source']
    with db:
        run_id = db.execute("""INSERT INTO runs(started_at,state,query,automatic)
                            VALUES(?,'collecting',?,?)""", (started.isoformat(),query,not immediate)).lastrowid
    try:
        topic = collect.prepare_topic(db,day,settings,end,now,slot=slot,manual=immediate)
        if not topic:
            with db:
                db.execute("UPDATE runs SET state='empty',finished_at=? WHERE id=?",
                           (now().isoformat(),run_id))
            print('新着なし',day,flush=True)
            return started.date()
        print('公開待ち',topic['title'],flush=True)
        while now() < target:
            sleep(10)
        if now() >= end:
            raise TimeoutError('公開終了時刻を過ぎました')
        path = publish.topic_path(day,topic['slug'])
        feature_row = db.execute('SELECT * FROM daily_features WHERE day=? AND slot=?',
                                 (day,slot)).fetchone()
        with db:
            refs = collect.article_refs(db,feature_row)
        sha = publish.commit(day,path,topic['content'],topic['title'],feature_row,
                             automatic=not immediate, notify_once=notify_once)
        with db:
            db.execute("""INSERT INTO articles(path,title,article_date,git_sha,status)
                          VALUES(?,?,?,?,'committed')""", (path,topic['title'],day,sha))
            db.executemany('INSERT INTO article_papers VALUES(?,?)',
                           [(path,pid) for pid in refs | {topic['paper_id']}])
            db.execute("UPDATE runs SET state='committed',article=? WHERE id=?", (path,run_id))
        if immediate and notice.is_file():
            # A pending push reuses this commit, including its notification trailer.
            try:
                notice.unlink(missing_ok=True)
            except OSError:
                print('使用済みの通知指定を削除できませんでした。', notice.name, flush=True)
        finalize(db,{'git_sha':sha,'path':path},end)
        print(f'GitHubへ送信しました（本日{sent+1}/{DAILY_LIMIT}本）',sha,flush=True)
    except collect.RepairLimit as exc:
        with db:
            db.execute("UPDATE runs SET state='needs_review',message=?,finished_at=? WHERE id=?",
                       (str(exc)[:600],now().isoformat(),run_id))
        raise
    except Exception as exc:
        with db:
            db.execute("""UPDATE runs SET message=?,finished_at=?,
                       state=CASE WHEN state='committed' THEN state ELSE 'failed' END WHERE id=?""",
                       (str(exc)[:600],now().isoformat(),run_id))
        raise


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--now',action='store_true',help='今すぐ1本処理し、GitHubへ送信して終了')
    mode.add_argument('--menu',action='store_true',help='通知の有無を選んで1本投稿')
    mode.add_argument('--watch',action='store_true',help='この画面を開いている間のみ実行')
    mode.add_argument('--check-source',action='store_true',help='一覧と既報件数を確認。抽選・生成・投稿なし')
    parser.add_argument('--notify',action=argparse.BooleanOptionalAction,default=None,
                        help='手動投稿の公開成功後に当日分をまとめてSlackに通知')
    args = parser.parse_args()
    if args.notify is not None and not args.now:
        parser.error('通知の指定は --now と一緒に使用してください。')
    if args.menu:
        print('1  新しい記事を1本公開（Slack通知なし）')
        print('2  新しい記事を1本公開（当日分をまとめてSlackに通知）')
        try:
            choice = input('番号を選択してください（Enterで終了） > ').strip()
        except EOFError:
            return
        if choice not in ('1','2'):
            print('投稿せずに終了します。')
            return
        args.now, args.notify = True, choice == '2'
    settings = read_settings()
    if args.watch and settings['auto_limit'] == 0:
        print('手動投稿のみの設定です。自動投稿は開始しません。')
        return
    if not catalog.DATABASE.is_file():
        raise SystemExit('先に scripts/catalog.py でCSVを移行してください')
    with closing(catalog.connect()) as db:
        print('登録済み論文',db.execute('SELECT count(*) FROM papers').fetchone()[0])
        print(f'新規記事は日本時間で1日最大{DAILY_LIMIT}本です。')
        if args.check_source:
            items = collect.recent()
            print('取得',len(items),'件　未掲載',len(collect.candidates(db,items)),'件')
            return
        if not args.watch and not args.now:
            print('設定確認のみ。投稿する場合は --now または --now --notify を指定してください。')
            return
        catalog.sync_published(db, publish.ROOT)
        collect.codex_binary()
        if args.now:
            with single_instance():
                print('手動で1本処理し、GitHubへ送信します。',flush=True)
                return run_day(db,settings,immediate=True,notify=args.notify)
        # A sleeping watcher must not block --now. Only one writer can draw or send.
        with single_instance('schedule.lock'):
            print('日次処理を開始しました。Ctrl+C で終了します。',flush=True)
            while True:
                try:
                    with single_instance(skip_busy=True) as acquired:
                        completed = None
                        if acquired:
                            with awake_during_work():
                                completed = run_day(db,settings)
                    wait_for_next_check(settings, completed=completed)
                except collect.RepairLimit as exc:
                    print(now(),str(exc),'本日の自動修正を停止しました。',file=sys.stderr,flush=True)
                except Exception as exc:
                    print(now(),str(exc),'5分後に再確認します',file=sys.stderr,flush=True)
                    sleep(300)


if __name__ == '__main__':
    try:
        main()
    except collect.RepairLimit as exc:
        raise SystemExit(f'{exc} 原稿は保存済みです。--now で部分修正を再開できます。')
    except collect.CodexTimeout as exc:
        raise SystemExit(f'{exc} 同日の同じ投稿枠なら .\\Start-Arxiv.cmd --now で途中から再開できます。') from None
    except KeyboardInterrupt:
        print('日次処理を終了しました。')
