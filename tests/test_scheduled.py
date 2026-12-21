"""Windows daily entry point. No network or publication."""
import sys
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
from datetime import datetime, timedelta
from tempfile import TemporaryDirectory
from contextlib import closing

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
import catalog
import daily
import scheduled


class ScheduleTests(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        db = Path(tmp.name)/'trial.sqlite3'
        with closing(catalog.connect(db)):
            pass
        real_connect = catalog.connect
        self.mock(catalog,'DATABASE',db)
        self.connect = self.mock(catalog,'connect',side_effect=lambda:real_connect(db))
        self.current = datetime(2026,12,18,10,30,tzinfo=daily.JST)
        self.settings = dict(daily.read_settings(), auto_limit=1)
        self.mock(daily,'read_settings',return_value=self.settings)
        self.clock = self.mock(daily,'now',return_value=self.current)
        self.runner = self.mock(daily,'run_day',return_value=self.current.date())
        self.sleep = self.mock(daily,'sleep',side_effect=AssertionError('unexpected wait'))

    def mock(self,*args,**kwargs):
        obj = patch.object(*args,**kwargs)
        self.addCleanup(obj.stop)
        return obj.start()

    def test_manual_only_ignores_old_scheduled_tasks(self):
        self.settings['auto_limit'] = 0
        scheduled.run()
        self.connect.assert_not_called()
        self.runner.assert_not_called()
        self.sleep.assert_not_called()

    def test_running_watch_does_not_touch_db(self):
        with daily.single_instance('schedule.lock'):
            scheduled.run()
        self.connect.assert_not_called()
        self.runner.assert_not_called()

    def test_after_start_process_and_check_limit(self):
        self.clock.return_value=self.current+timedelta(hours=5)
        self.runner.side_effect=[None,self.current.date()]
        self.sleep.side_effect=None
        scheduled.run()
        self.assertEqual(self.runner.call_count,2)
        self.sleep.assert_called_once_with(45)
        self.assertEqual(self.runner.call_args.kwargs,{})
        with daily.single_instance('schedule.lock',skip_busy=True) as free:
            self.assertTrue(free)

    def test_before_window(self):
        self.clock.return_value=self.current-timedelta(minutes=1)
        scheduled.run()
        self.connect.assert_not_called()

    def test_manual_job_does_not_overlap(self):
        self.sleep.side_effect=lambda seconds: setattr(self.clock,'return_value',self.current+timedelta(days=1))
        with daily.single_instance():
            scheduled.run()
        self.sleep.assert_called_once_with(45)
        self.runner.assert_not_called()

    def test_no_publication_after_midnight(self):
        self.runner.return_value=None
        self.sleep.side_effect=lambda seconds: setattr(self.clock,'return_value',self.current+timedelta(days=1))
        scheduled.run()
        self.runner.assert_called_once()
