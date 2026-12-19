#!/usr/bin/env python3
"""Write the Campaign Table's Firebase web API key into www/games/campaign/lib/firebase-key.js.

The key is not stored in the repo. The workflows pass it in from the FIREBASE_API_KEY repo secret
(Settings > Secrets and variables > Actions), and the written file is kept out of git by .gitignore.

For local testing:  FIREBASE_API_KEY=... python3 tools/write_firebase_key.py

Without the key the build still works, but the Campaign Table's accounts and online tables are off
(campaigns save on the device only), so the workflows show a warning.
"""
import os
import re
import sys

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..',
                   'www', 'games', 'campaign', 'lib', 'firebase-key.js')


def main():
    key = os.environ.get('FIREBASE_API_KEY', '').strip()
    if not key:
        if os.path.exists(OUT):
            os.remove(OUT)
        print('::warning::The FIREBASE_API_KEY secret is not set, so Campaign Table accounts and online '
              'tables will be off in this build. Add it under Settings > Secrets and variables > Actions.')
        return
    if not re.fullmatch(r'[A-Za-z0-9_-]{20,100}', key):
        sys.exit('::error::FIREBASE_API_KEY does not look like a Firebase web API key '
                 '(letters, digits, - and _ only). Check the secret.')
    with open(OUT, 'w') as f:
        f.write('window.CT_FIREBASE_API_KEY = %r;\n' % key)
    print('Wrote the Firebase web key to www/games/campaign/lib/firebase-key.js')


if __name__ == '__main__':
    main()
