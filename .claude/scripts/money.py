#!/usr/bin/env python3
"""Ledger tool for jarvis/memory/finances.md (Alfred money tracking).

  money.py add --type income|expense --amount 150 --business ccd [--category service] --desc "Intensive, X5" [--date YYYY-MM-DD]
  money.py budget --category marketing --amount 200        (set/replace a monthly budget; --amount 0 removes it)
  money.py recalc [--month YYYY-MM]                          (rewrite Summary + "Spent this month")
  money.py report [--month YYYY-MM | --all]                  (print a cashflow breakdown, changes nothing)

Totals are computed from the Ledger table only, in cents, so they are exact.
"""
import argparse, datetime as dt, re, sys
from collections import defaultdict
from decimal import Decimal, InvalidOperation
from pathlib import Path

FILE = Path(__file__).resolve().parents[2] / 'jarvis' / 'memory' / 'finances.md'
BUSINESSES = ('ccd', 'websites', 'cedari', 'kontor', 'personal', 'other')


def today():
    try:
        from zoneinfo import ZoneInfo
        return dt.datetime.now(ZoneInfo('Europe/Berlin')).date()
    except Exception:
        return dt.date.today()


def money(s):
    """Parse '1.200,50', '1,200.50', '150', '150 €' -> Decimal."""
    t = str(s).replace('€', '').replace('EUR', '').replace(' ', '').replace(' ', '').strip()
    if not t:
        raise ValueError('empty amount')
    if ',' in t and '.' in t:
        t = t.replace('.', '').replace(',', '.') if t.rfind(',') > t.rfind('.') else t.replace(',', '')
    elif ',' in t:
        head, _, tail = t.rpartition(',')
        t = head.replace(',', '') + '.' + tail if len(tail) <= 2 else t.replace(',', '')
    try:
        return Decimal(t).quantize(Decimal('0.01'))
    except InvalidOperation:
        raise ValueError(f'not an amount: {s!r}')


def fmt(d):
    return f'{d:,.2f}'


def section(lines, title):
    """Return (start, end) line indexes of the table rows (after the separator) in section `## title`."""
    try:
        h = next(i for i, l in enumerate(lines) if l.strip().lower().startswith('## ' + title.lower()))
    except StopIteration:
        raise SystemExit(f'Section "## {title}" not found in {FILE}.')
    i = h + 1
    while i < len(lines) and not lines[i].lstrip().startswith('|'):
        i += 1
    if i + 1 >= len(lines) or not re.match(r'^\s*\|[\s:|-]+\|\s*$', lines[i + 1]):
        raise SystemExit(f'Table under "## {title}" is broken (header/separator missing).')
    start = end = i + 2
    while end < len(lines) and lines[end].lstrip().startswith('|'):
        end += 1
    return start, end


def cells(line):
    return [c.strip() for c in line.strip().strip('|').split('|')]


def read():
    if not FILE.exists():
        raise SystemExit(f'{FILE} is missing.')
    return FILE.read_text(encoding='utf-8').split('\n')


def ledger(lines):
    s, e = section(lines, 'Ledger')
    rows = []
    for n, l in enumerate(lines[s:e], s + 1):
        c = cells(l)
        if len(c) != 6:
            raise SystemExit(f'Ledger line {n} has {len(c)} columns, expected 6: {l}')
        date, typ, bus, cat, desc, amt = c
        try:
            dt.date.fromisoformat(date)
            amount = money(amt)
        except ValueError as err:
            raise SystemExit(f'Ledger line {n}: {err}')
        if typ.lower() not in ('income', 'expense'):
            raise SystemExit(f'Ledger line {n}: type must be income or expense, got "{typ}".')
        rows.append({'date': date, 'type': typ.lower(), 'business': bus.lower(), 'category': cat.lower(), 'desc': desc, 'amount': amount})
    return rows


def totals(rows, month):
    sel = [r for r in rows if month is None or r['date'].startswith(month)]
    inc = sum((r['amount'] for r in sel if r['type'] == 'income'), Decimal('0.00'))
    exp = sum((r['amount'] for r in sel if r['type'] == 'expense'), Decimal('0.00'))
    return sel, inc, exp


def write(lines):
    lines = [re.sub(r'^_Last updated: \d{4}-\d{2}-\d{2}', f'_Last updated: {today().isoformat()}', l) for l in lines]
    FILE.write_text('\n'.join(lines), encoding='utf-8')


def recalc(lines, month):
    rows = ledger(lines)
    _, inc, exp = totals(rows, month)
    for i, l in enumerate(lines):
        if l.strip().lower().startswith('## summary'):
            lines[i] = f'## Summary (current month: {month})'
    s, e = section(lines, 'Summary')
    for i in range(s, e):
        c = cells(lines[i])
        if len(c) >= 2:
            val = {'income': inc, 'expenses': exp, 'profit': inc - exp}.get(c[0].lower())
            if val is not None:
                lines[i] = f'| {c[0]} | {fmt(val)} |'
    s, e = section(lines, 'Budgets')
    spent = defaultdict(lambda: Decimal('0.00'))
    for r in rows:
        if r['type'] == 'expense' and r['date'].startswith(month):
            spent[r['category']] += r['amount']
    for i in range(s, e):
        c = cells(lines[i])
        if len(c) == 3:
            lines[i] = f'| {c[0]} | {c[1]} | {fmt(spent[c[0].lower()])} |'
    return lines, inc, exp


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest='cmd', required=True)
    p = sub.add_parser('add')
    p.add_argument('--type', required=True, choices=('income', 'expense'))
    p.add_argument('--amount', required=True)
    p.add_argument('--business', required=True, choices=BUSINESSES)
    p.add_argument('--category', default='-')
    p.add_argument('--desc', required=True)
    p.add_argument('--date')
    p = sub.add_parser('budget'); p.add_argument('--category', required=True); p.add_argument('--amount', required=True)
    p = sub.add_parser('recalc'); p.add_argument('--month')
    p = sub.add_parser('report'); p.add_argument('--month'); p.add_argument('--all', action='store_true')
    a = ap.parse_args()

    lines = read()
    month = getattr(a, 'month', None) or today().strftime('%Y-%m')
    clean = lambda s: str(s).replace('|', '/').replace('\n', ' ').strip()

    if a.cmd == 'add':
        date = a.date or today().isoformat()
        try:
            dt.date.fromisoformat(date)
            amount = money(a.amount)
        except ValueError as err:
            raise SystemExit(str(err))
        if amount <= 0:
            raise SystemExit('Amount must be positive (use --type expense for costs).')
        rows = ledger(lines)  # validates the existing table first
        s, e = section(lines, 'Ledger')
        pos = s + sum(1 for r in rows if r['date'] <= date)  # keep the ledger sorted by date
        lines.insert(pos, f'| {date} | {a.type} | {a.business} | {clean(a.category).lower() or "-"} | {clean(a.desc)} | {fmt(amount)} |')
        lines, inc, exp = recalc(lines, date[:7])
        write(lines)
        print(f'Logged {a.type} {fmt(amount)} € ({a.business}, {clean(a.desc)}) on {date}.')
        print(f'{date[:7]}: income {fmt(inc)} € · expenses {fmt(exp)} € · profit {fmt(inc - exp)} €')
    elif a.cmd == 'budget':
        amount = money(a.amount)
        cat = clean(a.category).lower()
        s, e = section(lines, 'Budgets')
        idx = next((i for i in range(s, e) if cells(lines[i])[0].lower() == cat), None)
        if amount == 0:
            if idx is not None:
                del lines[idx]
        elif idx is not None:
            lines[idx] = f'| {cat} | {fmt(amount)} | 0.00 |'
        else:
            lines.insert(e, f'| {cat} | {fmt(amount)} | 0.00 |')
        lines, _, _ = recalc(lines, month)
        write(lines)
        print(f'Budget {cat}: ' + ('removed' if amount == 0 else f'{fmt(amount)} € / month'))
    elif a.cmd == 'recalc':
        lines, inc, exp = recalc(lines, month)
        write(lines)
        print(f'{month}: income {fmt(inc)} € · expenses {fmt(exp)} € · profit {fmt(inc - exp)} €')
    elif a.cmd == 'report':
        rows = ledger(lines)
        m = None if a.all else month
        sel, inc, exp = totals(rows, m)
        print(f'Cashflow {"all time" if m is None else m}: income {fmt(inc)} € · expenses {fmt(exp)} € · profit {fmt(inc - exp)} € · {len(sel)} entries')
        by = defaultdict(lambda: [Decimal('0.00'), Decimal('0.00')])
        for r in sel:
            by[r['business']][0 if r['type'] == 'income' else 1] += r['amount']
        for b, (i, x) in sorted(by.items()):
            print(f'  {b:<9} income {fmt(i):>10} · expenses {fmt(x):>10} · profit {fmt(i - x):>10}')
        s, e = section(lines, 'Budgets')
        for l in lines[s:e]:
            c = cells(l)
            if len(c) == 3:
                b = money(c[1])
                sp = sum((r['amount'] for r in sel if r['type'] == 'expense' and r['category'] == c[0].lower()), Decimal('0.00'))
                print(f'  budget {c[0]}: {fmt(sp)} of {fmt(b)} € ({(sp / b * 100 if b else 0):.0f} %)' + ('  OVER BUDGET' if sp > b else ''))


if __name__ == '__main__':
    main()
