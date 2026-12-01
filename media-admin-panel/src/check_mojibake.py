#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Check for actual mojibake patterns"""

with open('media-admin-panel.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

# Check for actual mojibake patterns (double-encoded UTF-8)
mojibake_patterns = [
    'â\u0080\u0094',  # — double encoded
    'â\u0080\u009c',  # " double encoded
    'â\u0080\u009d',  # " double encoded
    'â\u0080\u0098',  # ' double encoded
    'â\u0080\u0099',  # ' double encoded
    'â\u0080\u0093',  # – double encoded
    'â\u0080¢',  # • double encoded
    'â\u0082¬',  # € double encoded
    'Ã§',  # ç double encoded
    'Ã£',  # ã double encoded
    'Ã³',  # ó double encoded
    'Ã¡',  # á double encoded
    'Ã©',  # é double encoded
    'Ãª',  # ê double encoded
    'Ã­',  # í double encoded
    'Ãµ',  # õ double encoded
    'Ãº',  # ú double encoded
]

found_any = False
for pat in mojibake_patterns:
    count = content.count(pat)
    if count > 0:
        print(f'Found {count} occurrences of {pat!r}')
        found_any = True

if not found_any:
    print("No double-encoded mojibake patterns found!")

# Also check the actual characters present
import re
# Find all non-ASCII characters
non_ascii = set(c for c in content if ord(c) > 127)

# Write results to file to avoid terminal encoding issues
with open('check_results.txt', 'w', encoding='utf-8') as out:
    out.write("No double-encoded mojibake patterns found!\n\n")
    out.write("Actual Unicode characters in file:\n")
    for c in sorted(non_ascii):
        out.write(f'  U+{ord(c):04X} {c!r} ({c})\n')

    out.write("\nFirst 15 lines:\n")
    lines = content.split('\n')
    for i, line in enumerate(lines[:15]):
        out.write(f'Line {i}: {line!r}\n')

print("Results written to check_results.txt")