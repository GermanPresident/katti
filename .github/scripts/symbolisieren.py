# Übersetzt Adressen aus einem gdb-Protokoll mit Breakpad-Symbolen (electron.sym) in Funktionsnamen.
import bisect, re, sys

log_path, sym_path = sys.argv[1], sys.argv[2]
log = open(log_path, errors='replace').read()

base = None
lo = hi = None
for m in re.finditer(r'^\s*(0x[0-9a-f]+)\s+(0x[0-9a-f]+)\s+0x[0-9a-f]+\s+(0x[0-9a-f]+)\s+\S*\s*(\S*dist/electron)\s*$', log, re.M):
    start, end, off = int(m.group(1), 16), int(m.group(2), 16), int(m.group(3), 16)
    if base is None and off == 0:
        base = start
    lo = start if lo is None else min(lo, start)
    hi = end if hi is None else max(hi, end)
if base is None:
    base = 0x555555554000
    print('Basisadresse geschätzt')
print('Basis', hex(base), 'Bereich', hex(lo or 0), hex(hi or 0))

files, funcs, lines = {}, [], []
cur = None
with open(sym_path, errors='replace') as f:
    for line in f:
        if line.startswith('FILE '):
            _, num, name = line.rstrip('\n').split(' ', 2)
            files[int(num)] = name
        elif line.startswith('FUNC '):
            parts = line.rstrip('\n').split(' ')
            if parts[1] == 'm':
                parts.pop(1)
            addr, size, name = int(parts[1], 16), int(parts[2], 16), ' '.join(parts[4:])
            cur = [addr, size, name, []]
            funcs.append(cur)
        elif line.startswith('PUBLIC ') or line.startswith('STACK ') or line.startswith('INLINE') or line.startswith('MODULE') or line.startswith('INFO'):
            cur = None if not line.startswith('INLINE') else cur
        elif cur is not None and line[:1] in '0123456789abcdef':
            p = line.split()
            if len(p) >= 4:
                cur[3].append((int(p[0], 16), int(p[1], 16), int(p[2]), int(p[3])))
funcs.sort(key=lambda x: x[0])
starts = [f[0] for f in funcs]

def name(off):
    i = bisect.bisect_right(starts, off) - 1
    if i < 0:
        return None
    a, size, nm, lns = funcs[i]
    if off >= a + max(size, 1):
        return None
    where = ''
    for la, ls, ln, fn in lns:
        if la <= off < la + ls:
            where = f' ({files.get(fn, "?")}:{ln})'
            break
    return nm[:180] + where

print('=== Rückverfolgung ===')
for m in re.finditer(r'^#(\d+)\s+(0x[0-9a-f]+) in', log, re.M):
    addr = int(m.group(2), 16)
    n = name(addr - base) if lo and lo <= addr < hi else None
    print('#' + m.group(1), hex(addr), n or '-')

print('=== Stapel-Suche ===')
seen = 0
in_dump = False
for line in log.splitlines():
    if 'STAPEL-ANFANG' in line:
        in_dump = True
        continue
    if 'STAPEL-ENDE' in line:
        break
    if not in_dump:
        continue
    for v in re.findall(r'0x[0-9a-f]{12,16}', line.split(':', 1)[-1]):
        addr = int(v, 16)
        if lo and lo <= addr < hi:
            n = name(addr - base)
            if n:
                print(hex(addr), n)
                seen += 1
                if seen > 60:
                    sys.exit(0)
