"""Today's date in Brisbane (UTC+10, no daylight saving), whatever the machine's own clock says.

venueplay's calendar (offer months, founding deadlines) runs on Brisbane's day. A date.today() on a UTC machine
reads 31 Dec between 00:00 and 10:00 Brisbane time on 1 Jan, so the gate judged the wrong day (review of the Jan 1
offer, 19 Dec 2026). `now` is epoch seconds, for tests; None means the real clock.
"""
import sys as _sys_help  # Jobs row 307: --help / -h prints the usage and stops before anything runs
if __name__ == '__main__' and {'-h', '--help'} & set(_sys_help.argv[1:]):
    print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]); _sys_help.exit(0)
import datetime
import time


def brisbane_today(now=None):
    secs = time.time() if now is None else now
    return datetime.datetime.fromtimestamp(secs, datetime.timezone(datetime.timedelta(hours=10))).date()
