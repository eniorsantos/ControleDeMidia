#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Remove invalid control characters and fix smart quote artifacts"""

with open('media-admin-panel.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

# Remove invalid control characters (C1 control codes that shouldn't be in text)
# U+0081, U+008D, U+008F, U+0090 are C1 controls - remove them
content = content.replace('\u0081', '')
content = content.replace('\u008d', '')
content = content.replace('\u008f', '')
content = content.replace('\u0090', '')

# Fix smart quote artifacts: em dash + right double quote -> just em dash
# The pattern —” should be — in comments
content = content.replace('—"', '—')

# Also check for other patterns
# Left/right double quotes around text that shouldn't have them
# But be careful - some might be intentional in JSX strings

# Write the cleaned file
with open('media-admin-panel.jsx', 'w', encoding='utf-8') as f:
    f.write(content)

print("Control characters cleaned!")

# Verify
with open('media-admin-panel.jsx', 'r', encoding='utf-8') as f:
    content2 = f.read()

# Check control chars are gone
for c in ['\u0081', '\u008d', '\u008f', '\u0090']:
    count = content2.count(c)
    if count > 0:
        print(f"WARNING: Still found {count} occurrences of {c!r}")
    else:
        print(f"OK: {c!r} removed")

print("Done!")