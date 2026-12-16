#!/usr/bin/env python3
"""Safe editor for jarvis/memory/reminders.json (Alfred reminders).

  reminders.py list [--all]
  reminders.py due [--hook]
  reminders.py add --title T [--due YYYY-MM-DD] [--priority high|medium|low] [--category business|money|life]
  reminders.py done ID | reopen ID | delete ID

The file is validated on every read and written atomically, so it never ends up half-written.
"""
import argparse, datetime as dt, json, os, sys, tempfile
from pathlib import Path

FILE = Path(__file__).resolve().parents[2] / 'jarvis' / 'memory' / 'reminders.json'
PRIORITIES = ('high', 'medium', 'low')
CATEGORIES = ('business', 'money', 'life')
STATUSES = ('pending', 'done')


def today():
    try:
        from zoneinfo import ZoneInfo
        return dt.datetime.now(ZoneInfo('Europe/Berlin')).date()
    except Exception:
        return dt.date.today()


def valid_date(s):
    if s in (None, ''):
        return None
    try:
        return dt.date.fromisoformat(s).isoformat()
    except ValueError:
        raise SystemExit(f'Invalid date "{s}": use YYYY-MM-DD.')


def load():
    if not FILE.exists():
        return {'reminders': []}
    try:
        data = json.loads(FILE.read_text(encoding='utf-8') or '{"reminders": []}')
    except json.JSONDecodeError as e:
        raise SystemExit(f'{FILE} is not valid JSON ({e}); fix it before changing reminders.')
    if not isinstance(data, dict) or not isinstance(data.get('reminders'), list):
        raise SystemExit(f'{FILE} must look like {{"reminders": [...]}}.')
    for r in data['reminders']:
        if not isinstance(r, dict) or not r.get('id') or not r.get('title'):
            raise SystemExit(f'Broken reminder entry: {r!r}')
    return data


def save(data):
    text = json.dumps(data, ensure_ascii=False, indent=2) + '\n'
    json.loads(text)  # never write something that does not parse
    FILE.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=FILE.parent, prefix='.reminders-', suffix='.json')
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        f.write(text)
    os.replace(tmp, FILE)


def find(data, rid):
    for r in data['reminders']:
        if r['id'] == rid:
            return r
    raise SystemExit(f'No reminder with id "{rid}".')


def fmt(r):
    due = r.get('due_date') or 'no date'
    return f"[{r['id']}] {r['title']} · due {due} · {r.get('priority', 'medium')} · {r.get('category', 'life')} · {r.get('status', 'pending')}"


def sort_key(r):
    return (r.get('status') == 'done', r.get('due_date') or '9999-12-31', PRIORITIES.index(r.get('priority', 'medium')) if r.get('priority') in PRIORITIES else 1)


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest='cmd', required=True)
    p = sub.add_parser('list'); p.add_argument('--all', action='store_true')
    p = sub.add_parser('due'); p.add_argument('--hook', action='store_true')
    p = sub.add_parser('add')
    p.add_argument('--title', required=True)
    p.add_argument('--due')
    p.add_argument('--priority', choices=PRIORITIES, default='medium')
    p.add_argument('--category', choices=CATEGORIES, default='life')
    for name in ('done', 'reopen', 'delete'):
        sub.add_parser(name).add_argument('id')
    a = ap.parse_args()

    if a.cmd == 'due' and a.hook:
        # SessionStart hook: stay silent and never fail the session.
        try:
            data = load()
        except SystemExit as e:
            print(f'Alfred: reminders.json problem: {e}')
            return
    else:
        data = load()

    items = data['reminders']
    if a.cmd == 'list':
        shown = sorted((r for r in items if a.all or r.get('status', 'pending') == 'pending'), key=sort_key)
        print('\n'.join(map(fmt, shown)) if shown else 'No reminders.')
    elif a.cmd == 'due':
        t = today().isoformat()
        due = sorted((r for r in items if r.get('status', 'pending') == 'pending' and r.get('due_date') and r['due_date'] <= t), key=sort_key)
        if due:
            head = f'Alfred reminders due today or overdue ({t}) — mention these to Darius first:' if a.hook else f'Due today or overdue ({t}):'
            print(head)
            for r in due:
                print('- ' + fmt(r) + (' · OVERDUE' if r['due_date'] < t else ''))
        elif not a.hook:
            print(f'Nothing due today or overdue ({t}).')
    elif a.cmd == 'add':
        n = max([int(r['id'][1:]) for r in items if str(r['id'])[:1] == 'r' and str(r['id'])[1:].isdigit()] + [0]) + 1
        r = {'id': f'r{n}', 'title': a.title.strip(), 'due_date': valid_date(a.due), 'priority': a.priority,
             'category': a.category, 'status': 'pending'}
        if not r['title']:
            raise SystemExit('Title is empty.')
        items.append(r); save(data); print('Added ' + fmt(r))
    elif a.cmd in ('done', 'reopen'):
        r = find(data, a.id); r['status'] = 'done' if a.cmd == 'done' else 'pending'; save(data); print('Updated ' + fmt(r))
    elif a.cmd == 'delete':
        r = find(data, a.id); items.remove(r); save(data); print('Deleted ' + fmt(r))


if __name__ == '__main__':
    main()
