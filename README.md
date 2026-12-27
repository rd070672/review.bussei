# Review

公開先 https://review.bussei.jp/

リポジトリ rd070672/review.bussei

ローカルフォルダ review-bussei

## 記事と定期更新

- 手書きの原稿は src/topic/YYMM/YYYY-MM-DD_slug.md に置き、src/index.md と .vitepress/config.mts に登録します。執筆要領は src/ARTICLE_GUIDE.md です。
- PowerShell で `.\up --check` により対象確認、`.\up` でサイトを送信します。`.\up 2612` は該当月の追跡済み原稿だけを送信します。運用スクリプト自体の変更は別途 git add と commit が必要です。
- 新しい論文レビューには[alphaXiv](https://www.alphaxiv.org/docs/mcp)を使います。直近7日間のcond-matからSQLiteで未紹介の候補を絞り、推薦票、閲覧数、要旨の評価で順位を決めます。
- `.\Start-Arxiv.cmd --set-key` でWindowsにAPIキーを登録・更新できます。キーはリポジトリに入れないでください。
- `.\Start-Arxiv.cmd --check-source` で候補を表示します。`.\Start-Arxiv.cmd` で下書きを1本保存します。公開とSlack通知は行いません。
- alphaXivの利用枠を使い切った場合はarXivの新着候補を評価します。詳しくは[運用手順](AUTOMATION.md)を参照してください。
- ランキングの更新は毎日05:23 JSTと手動実行時です。記事の生成やSlack通知は行いません。Slackの送信先はGitHub Actionsのリポジトリシークレット `SLACK_WEBHOOK_URL` です。

## 既存記事の修正と演習の追加

1. `src/topic/YYMM/` で対象の原稿を開き、URLを維持するためファイル名はそのままにします。題名も変える場合は一覧とサイドバーを確認します。
2. 読者向けの問いを追加するときは、既存の章構成を維持し、関連する節に対象図、比較条件、読み取る量と単位、考察する点を書きます。詳しい演習や計算は Notes や Tools の該当ページにリンクします。
3. `npm.cmd run docs:dev` で図・数式・引用を確認し、Ctrl+C で停止します。`.\up --check` で対象を確認して `.\up` で公開します。親フォルダの `.\bussei\up-all --check` と `.\bussei\up-all` で5サイトをまとめて確認・送信できます。

## ビルドと公開

Node.js 24 と npm を使用します。PowerShell で以下を実行します。

    npm.cmd ci
    npm.cmd run docs:dev
    npm.cmd run docs:build
    npm.cmd run docs:preview

開発サーバーの停止は Ctrl+C です。公開前に git status で対象を確認し、リポジトリ直下で .\up を実行します。main への通常の push で GitHub Actions が起動します。Actions の Deploy と公開 URL を確認してください。失敗時にはログから原因を確認し、修正して再送します。GitHub Pages の Source は GitHub Actions、Custom domain は review.bussei.jp です。

## 共通設定

.vitepress/theme の Bussei.vue と brand.css が共通部分、accent.css がサイト固有色、connections.json が関連リンクです。公開時に .vitepress/digest.mjs がポータル用の新着・主要項目を生成します。
計測・広告を追加する前に既存のタグと GTM の配信設定を確認してください。認証情報や個人用の記録はコミットしないでください。
