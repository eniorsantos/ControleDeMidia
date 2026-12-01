#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Fix UTF-8 encoding issues in media-admin-panel.jsx"""

import re

# Read the file
with open('media-admin-panel.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

# Replace all mojibake patterns
replacements = {
    # Portuguese characters
    'Ã§': 'ç',
    'Ã£': 'ã',
    'Ã³': 'ó',
    'Ã¡': 'á',
    'Ã©': 'é',
    'Ãª': 'ê',
    'Ã­': 'í',
    'Ãµ': 'õ',
    'Ãº': 'ú',
    'Ã‡': 'Ç',
    'Ã': 'Ã',
    'Ã"': 'Ó',
    'Ã': 'Á',
    'Ã‰': 'É',
    'ÃŠ': 'Ê',
    'Ã': 'Í',
    'Ã•': 'Õ',
    'Ãš': 'Ú',

    # Quotes and dashes
    'â€œ': '"',
    'â€': '"',
    'â€˜': "'",
    'â€™': "'",
    'â€¢': '•',
    'â€"': '—',
    'â€"': '–',
    'â€': '—',
    'â€': '–',
    'â€': '—',

    # Additional dash patterns (raw bytes)
    'â\u0080\u009c': '"',
    'â\u0080\u009d': '"',
    'â\u0080\u0098': "'",
    'â\u0080\u0099': "'",
    'â\u0080\u0093': '–',
    'â\u0080\u0094': '—',
    'â\u0080¢': '•',

    # Remaining patterns seen in file
    '—"': '—',  # em dash followed by quote
    '"': '"',   # double quote artifact
    '"': '"',   # double quote artifact
    '"': '"',   # double quote artifact
    ''': "'",   # single quote artifact
    ''': "'",   # single quote artifact
    '—"': '—',  # another variant
    'â\u0080\u009d': '"',  # right double quote
    'â\u0080\u009c': '"',  # left double quote
    '—': '—',   # em dash directly
    'â\u0080\u0099': "'",  # right single quote
    'â\u0080\u0098': "'",  # left single quote

    # More em dash patterns seen in file
    '—': '—',   # em dash (UTF-8 bytes interpreted as Latin-1)
    '—': '—',   # em dash variant
    '—': '—',   # em dash variant

    # Checkmarks and symbols
    'âœ"': '✓',
    'âœ—': '✗',
    'âš¡': '⚡',
    'âŽ': '⏯',
    'â¬¡': '💡',
    'ðŸ"‹': '📋',
    'ðŸ"Š': '📊',
    'ðŸ"ˆ': '📈',
    'ðŸŽ¬': '🎬',
    'ðŸ–¼': '🖼',
    'ðŸŽµ': '🎵',
    'ðŸ–¥': '📥',
    'ðŸ"': '🔍',
    'ðŸ—‘': '🗑',
    'ðŸ‘¤': '👤',
    'ðŸ‘¥': '👥',
    'ðŸ¢': '🏢',
    'ðŸ"¢': '📢',
    'ðŸšª': '🚪',
    'ðŸ‘': '👁',
    'ðŸ"„': '📄',
    'âœ': '✏',
    'âž•': '➕',
    'â§': '©',
    'â†': '↻',
    'âœ"': '✅',
    'âœ•': '❌',
    'â³': '⏳',
    'â¬†': '📥',
    'â¬‡': '📥',
    'âŠ™': '⚙',
    'â›"': '🚀',
    'âš™': '⚙',
    'âœ"': '✅',

    # Box drawing characters
    'â•': '─',
    'â•': '│',
    'â”€': '─',
    'â”‚': '│',
    'â”œ': '├',
    'â”´': '└',
    'â”¬': '┌',
    'â”': '┐',

    # Specific patterns
    'âœ"': '✅',
}

for old, new in replacements.items():
    content = content.replace(old, new)

# Write the fixed file
with open('media-admin-panel.jsx', 'w', encoding='utf-8') as f:
    f.write(content)

print("Encoding fixed successfully!")