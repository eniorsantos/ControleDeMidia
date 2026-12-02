#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Fix double-encoded UTF-8 byte sequences in media-admin-panel.jsx"""

# Read the file as raw bytes
with open('media-admin-panel.jsx', 'rb') as f:
    content = f.read()

# The double-encoded patterns and their correct UTF-8 emoji bytes
# These are the byte sequences that result from: original UTF-8 -> read as Latin-1 -> re-encoded as UTF-8
replacements = {
    # 📢 (F0 9F 93 A2) -> read as Latin-1: ðŸ"¢ -> UTF-8: C3 B0 C5 B8 E2 80 9C C2 A2
    b'\xc3\xb0\xc5\xb8\xe2\x80\x9c\xc2\xa2': b'\xf0\x9f\x93\xa2',

    # 📊 (F0 9F 93 8A) -> read as Latin-1: ðŸŠ -> UTF-8: C3 B0 C5 B8 E2 80 9A
    b'\xc3\xb0\xc5\xb8\xe2\x80\x9a': b'\xf0\x9f\x93\x8a',

    # 📈 (F0 9F 93 88) -> read as Latin-1: ðŸˆ -> UTF-8: C3 B0 C5 B8 E2 80 98
    b'\xc3\xb0\xc5\xb8\xe2\x80\x98': b'\xf0\x9f\x93\x88',

    # 🔔 (F0 9F 94 82) -> read as Latin-1: ðŸ" -> UTF-8: C3 B0 C5 B8 E2 80 9C (but different last byte)
    # Actually need to check the exact bytes
    # Let's also handle the search icon 🔍 (F0 9F 94 8D)

    # 📎 (F0 9F 93 8E) -> ðŸ‹
    b'\xc3\xb0\xc5\xb8\xe2\x80\x9e': b'\xf0\x9f\x93\x8e',

    # 📄 (F0 9F 93 84) -> ðŸ"
    b'\xc3\xb0\xc5\xb8\xe2\x80\x9c': b'\xf0\x9f\x93\x84',  # This might conflict with 📢

    # 🖼 (F0 9F 96 BC) -> ðŸ¼
    b'\xc3\xb0\xc5\xb8\xe2\x80\x9c\xc2\xbc': b'\xf0\x9f\x96\xbc',

    # 🔍 (F0 9F 94 8D) -> ðŸ'
    b'\xc3\xb0\xc5\xb8\xe2\x80\x99': b'\xf0\x9f\x94\x8d',

    # 🗑 (F0 9F 97 91) -> ðŸ—
    b'\xc3\xb0\xc5\xb8\xe2\x80\x94': b'\xf0\x9f\x97\x91',

    # 👤 (F0 9F 91 A4) -> ðŸ¤
    b'\xc3\xb0\xc5\xb8\xe2\x80\x9c\xc2\xa4': b'\xf0\x9f\x91\xa4',

    # 👥 (F0 9F 91 A5) -> ðŸ¥
    b'\xc3\xb0\xc5\xb8\xe2\x80\x9c\xc2\xa5': b'\xf0\x9f\x91\xa5',

    # 🏢 (F0 9F 8F A2) -> ðŸ¢ (already correct in line 900!)
    # The emoji at offset 32308 is F0 9F 8F A2 which is correct 🏢

    # 🚪 (F0 9F 9A AA) -> ðŸª
    b'\xc3\xb0\xc5\xb8\xe2\x80\x9c\xe2\x80\xaa': b'\xf0\x9f\x9a\xaa',

    # 👁 (F0 9F 91 81) -> ðŸ'
    b'\xc3\xb0\xc5\xb8\xe2\x80\x99\xc2\x81': b'\xf0\x9f\x91\x81',

    # ✏ (E2 9C 8F) -> âœ -> C3 A2 E2 80 9C C5 8F
    b'\xc3\xa2\xe2\x80\x9c\xc5\x8f': b'\xe2\x9c\x8f',

    # ➕ (E2 9D 95) -> âž• -> C3 A2 E2 80 9C E2 9D 95
    b'\xc3\xa2\xe2\x80\x9c\xe2\x9d\x95': b'\xe2\x9d\x95',

    # © (C2 A9) -> Â© -> C2 82 C2 A9
    b'\xc2\x82\xc2\xa9': b'\xc2\xa9',

    # ↻ (E2 86 BB) -> â† -> C3 A2 E2 80 9C E2 86 BB
    b'\xc3\xa2\xe2\x80\x9c\xe2\x86\xbb': b'\xe2\x86\xbb',

    # ✅ (E2 9C 85) -> âœ -> C3 A2 E2 80 9C E2 9C 85
    b'\xc3\xa2\xe2\x80\x9c\xe2\x9c\x85': b'\xe2\x9c\x85',

    # ❌ (E2 9D 8C) -> âœŒ -> C3 A2 E2 80 9C E2 9D 8C
    b'\xc3\xa2\xe2\x80\x9c\xe2\x9d\x8c': b'\xe2\x9d\x8c',

    # ⏳ (E2 8F B3) -> â³ -> C3 A2 C2 8F C2 B3
    b'\xc3\xa2\xc2\x8f\xc2\xb3': b'\xe2\x8f\xb3',

    # 📥 (F0 9F 93 A5) -> ðŸ¥ -> C3 B0 C5 B8 E2 80 9C C2 A5
    b'\xc3\xb0\xc5\xb8\xe2\x80\x9c\xc2\xa5': b'\xf0\x9f\x93\xa5',

    # ⚙ (E2 9A 99) -> âš¡ -> C3 A2 E2 80 9C E2 9A 99
    b'\xc3\xa2\xe2\x80\x9c\xe2\x9a\x99': b'\xe2\x9a\x99',

    # 🚀 (F0 9F 9A 80) -> ðŸ° -> C3 B0 C5 B8 E2 80 9C C2 80
    b'\xc3\xb0\xc5\xb8\xe2\x80\x9c\xc2\x80': b'\xf0\x9f\x9a\x80',

    # 🎬 (F0 9F 8E AC) -> ðŸŽ¬ -> C3 B0 C5 B8 C2 8E C2 AC
    b'\xc3\xb0\xc5\xb8\xc2\x8e\xc2\xac': b'\xf0\x9f\x8e\xac',

    # 🎵 (F0 9F 8E B5) -> ðŸŽµ -> C3 B0 C5 B8 C2 8E C2 B5
    b'\xc3\xb0\xc5\xb8\xc2\x8e\xc2\xb5': b'\xf0\x9f\x8e\xb5',

    # 📥 (F0 9F 93 A5) already handled above

    # 💡 (F0 9F 92 A1) -> ðŸ'¡ -> C3 B0 C5 B8 E2 80 99 C2 A1
    b'\xc3\xb0\xc5\xb8\xe2\x80\x99\xc2\xa1': b'\xf0\x9f\x92\xa1',

    # 📋 (F0 9F 93 8B) -> ðŸ‹ -> C3 B0 C5 B8 E2 80 9E? Actually 📋 = F0 9F 93 8B
    b'\xc3\xb0\xc5\xb8\xe2\x80\x9b': b'\xf0\x9f\x93\x8b',

    # 🔍 (F0 9F 94 8D) search icon - appears as ðŸ" (C3 B0 C5 B8 22)
    b'\xc3\xb0\xc5\xb8\x22': b'\xf0\x9f\x94\x8d',

    # 🔍 (F0 9F 94 8D) search icon - appears as ðŸ" (C3 B0 C5 B8 E2 80 9C 22)
    b'\xc3\xb0\xc5\xb8\xe2\x80\x9c\x22': b'\xf0\x9f\x94\x8d',

    # 🔄 (F0 9F 94 84) retry icon - appears as ðŸ"" (C3 B0 C5 B8 22 22)
    b'\xc3\xb0\xc5\xb8\x22\x22': b'\xf0\x9f\x94\x84',

    # 🧪 (F0 9F A7 AA) test tube - appears as ðŸ"Œ (C3 B0 C5 B8 22 C5 92)
    b'\xc3\xb0\xc5\xb8\x22\xc5\x92': b'\xf0\x9f\xa7\xaa',

    # 🧪 (F0 9F A7 AA) test tube - appears as ðŸ"Œ (C3 B0 C5 B8 E2 80 9C C5 92)
    b'\xc3\xb0\xc5\xb8\xe2\x80\x9c\xc5\x92': b'\xf0\x9f\xa7\xaa',

    # 📄 (F0 9F 93 84) with extra C5 A0 (Š)
    b'\xf0\x9f\x93\x84\xc5\xa0': b'\xf0\x9f\x93\x84',

    # 🔍 (F0 9F 94 8D) with extra C2 BE (¾)
    b'\xf0\x9f\x94\x8d\xc2\xbe': b'\xf0\x9f\x94\x8d',

    # ✅ (E2 9C 85) check - active user appears as ðŸ"'" (C3 B0 C5 B8 E2 80 9C 27)
    b'\xc3\xb0\xc5\xb8\xe2\x80\x9c\x27': b'\xe2\x9c\x85',

    # ❌ (E2 9D 8C) cross - inactive user appears as ðŸ"""" (C3 B0 C5 B8 E2 80 9C 22 22)
    b'\xc3\xb0\xc5\xb8\xe2\x80\x9c\x22\x22': b'\xe2\x9d\x8c',

    # 📭 (F0 9F 93 AD) empty mailbox - appears as ðŸ"" (C3 B0 C5 B8 E2 80 9C 22)
    b'\xc3\xb0\xc5\xb8\xe2\x80\x9c\x22': b'\xf0\x9f\x93\xad',

    # 🔑 (F0 9F 94 91) key - revoke tokens appears as â•Œ« (C3 A2 C5 92 C2 AB)
    b'\xc3\xa2\xc5\x92\xc2\xab': b'\xf0\x9f\x94\x91',

    # Box drawing characters - these are different
    # â• (E2 95 90) -> â\u0080\u0090? Actually box drawing in UTF-8
    # These might be from a different encoding issue
}

# Also handle the em dash patterns
# — (E2 80 94) when double encoded: read as Latin-1: — -> UTF-8: C3 A2 E2 80 94
# But we see patterns like E2 80 94 E2 80 9D (—")
em_dash_replacements = {
    b'\xe2\x80\x94\xe2\x80\x9d': b'\xe2\x80\x94',  # —" -> —
    b'\xe2\x80\x94\xe2\x80\x9c': b'\xe2\x80\x94',  # —" -> —
    b'\xe2\x80\x94': b'\xe2\x80\x94',  # Keep em dash as is
    # The smart quotes that appear in text
    b'\xe2\x80\x9c': b'"',  # " -> "
    b'\xe2\x80\x9d': b'"',  # " -> "
    b'\xe2\x80\x98': b"'",  # ' -> '
    b'\xe2\x80\x99': b"'",  # ' -> '
    b'\xe2\x80\x93': b'-',  # – -> -
    b'\xe2\x80\xa2': b'\xe2\x80\xa2',  # • keep bullet
    b'\xe2\x80\x9e': b'"',  # „ -> "
    b'\xe2\x80\x9b': b"'",  # ' -> '
}

# Apply replacements
for old, new in replacements.items():
    count = content.count(old)
    if count > 0:
        content = content.replace(old, new)
        print(f"Replaced {count} occurrences of {old.hex()} -> {new.hex()}")

for old, new in em_dash_replacements.items():
    count = content.count(old)
    if count > 0:
        content = content.replace(old, new)
        print(f"Replaced {count} occurrences of em-dash pattern {old.hex()} -> {new.hex()}")

# Write the fixed file
with open('media-admin-panel.jsx', 'wb') as f:
    f.write(content)

print("Double-encoded fix completed!")