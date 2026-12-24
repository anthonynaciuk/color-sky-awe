# Sleeps until LEAD minutes before the next 4 AM or 4 PM in Anchorage, then says go=yes. Used by .github/workflows/on-time.yml.
# If that is more than MAX hours away it stops at once with go=no: a later scheduled start will do the waiting.
import os, time, datetime as dt
from zoneinfo import ZoneInfo
LEAD, MAX, AK = 6, 5.6, ZoneInfo('America/Anchorage')

def next_four(now):                                   # now: aware UTC time. The first 4 o'clock whose start time is still ahead
    d = now.astimezone(AK).date()
    for day in (d, d + dt.timedelta(days=1)):
        for h in (4, 16):
            t = dt.datetime(day.year, day.month, day.day, h, tzinfo=AK).astimezone(dt.timezone.utc)
            if t - dt.timedelta(minutes=LEAD) > now: return t

if __name__ == '__main__':
    now = dt.datetime.now(dt.timezone.utc); test = os.environ.get('TEST_MINUTES', '').strip()
    target = now + dt.timedelta(minutes=float(test)) if test else next_four(now)
    start = target - dt.timedelta(minutes=0 if test else LEAD); hours = (start - now).total_seconds() / 3600
    go = hours <= MAX
    print('now %s, next target %s (%s in Anchorage), %.2f h to wait: %s' % (now.strftime('%H:%M UTC'), target.strftime('%H:%M UTC'), target.astimezone(AK).strftime('%a %I:%M %p'), hours, 'waiting' if go else 'too early, stopping'), flush=True)
    if go: time.sleep(max(0, (start - dt.datetime.now(dt.timezone.utc)).total_seconds())); print('go', dt.datetime.now(dt.timezone.utc).strftime('%H:%M:%S UTC'))
    if os.environ.get('GITHUB_OUTPUT'): open(os.environ['GITHUB_OUTPUT'], 'a').write('go=%s\n' % ('yes' if go else 'no'))
