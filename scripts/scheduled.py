"""Windows Task Scheduler entry point for one day's automatic publication."""
from contextlib import closing
import os
from pathlib import Path
import shutil
import subprocess
import sys
import traceback

import catalog
import collect
import daily


def run():
    settings = daily.read_settings()
    if settings['auto_limit'] == 0:
        print('手動投稿のみの設定です。定期投稿は行いません。')
        return
    today = daily.now().date()
    start, _, end = daily.schedule(settings, today)
    if not start <= daily.now() < end:
        print('本日の自動投稿時間外です。')
        return
    if not catalog.DATABASE.is_file():
        raise FileNotFoundError('本番DBがありません。空のDBは作成しません。')
    # A foreground watcher owns the same lock for its entire lifetime.
    with daily.single_instance('schedule.lock', skip_busy=True) as active:
        if not active:
            print('自動投稿が既に待機中です。何もせず終了します。')
            return
        with daily.awake_during_work():
            process(settings, end)


def process(settings, end):
    busy = False
    while daily.now() < end:
        with daily.single_instance(skip_busy=True) as acquired:
            if acquired:
                with closing(catalog.connect()) as db:
                    completed = daily.run_day(db, settings)
                if completed:
                    print('本日の自動処理は終了です。')
                    return
            elif not busy:
                print('手動処理が終わるまで待機します。')
                busy = True
        # Recheck the quota after each push. A pending commit may have
        # to wait until push_jst, even when no new draft is needed.
        daily.sleep(45)


def main():
    deps = Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies'
    if not shutil.which('git'):
        os.environ['PATH'] = str(deps/'native/git/cmd') + os.pathsep + os.environ.get('PATH','')
    if not shutil.which('git'):
        raise FileNotFoundError('Gitが見つかりません。')
    os.chdir(catalog.ROOT)
    print(f'[{daily.now().isoformat(timespec="seconds")}] 定期実行を確認します。')
    try:
        run()
    except collect.RepairLimit as exc:
        print(f'{exc} 自動修正は停止しました。手動で再開できます。')
        return 2
    except collect.CodexTimeout as exc:
        print(str(exc))
        return 1
    except Exception:
        traceback.print_exc()
        return 1
    finally:
        print(f'[{daily.now().isoformat(timespec="seconds")}] 定期実行を終了します。')
    return 0


if __name__ == '__main__':
    if Path(sys.executable).name.lower() == 'pythonw.exe':
        # A noninteractive console for the whole child tree, including Git and Codex.
        with (catalog.DATABASE.parent/'task.log').open('ab') as log:
            result = subprocess.run(
                [str(Path(sys.executable).with_name('python.exe')), '-B', '-u', '-X', 'utf8', __file__],
                cwd=catalog.ROOT, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
                creationflags=subprocess.CREATE_NO_WINDOW)
        raise SystemExit(result.returncode)
    raise SystemExit(main())
