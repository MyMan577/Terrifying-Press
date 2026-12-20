#!/usr/bin/env python3
"""Puts a LiteRT-LM Android release in a local Maven folder with its class files marked as Java 21.

LiteRT-LM 0.20.0 and newer ship class files marked Java 25 (major version 69). The Android build's D8 (AGP 8.10)
only reads up to Java 24, so the build stops there. Java 22 to 25 added no new bytecode features, so marking those
class files as Java 21 (major 65, which D8 and the Kotlin compiler already read) changes nothing they do.

Usage: litertlm_local_maven.py <aar> <pom> <out_maven_dir> <version>
Writes <out>/com/google/ai/edge/litertlm/litertlm-android/<version>-pp/ with the patched AAR and a POM for that
version (the same dependencies), so Gradle still pulls in what LiteRT-LM needs.
"""
import io
import os
import re
import sys
import zipfile

TARGET = 65  # Java 21


def patch_jar(data):
    """Returns (new jar bytes, number of class files changed)."""
    src = zipfile.ZipFile(io.BytesIO(data))
    out = io.BytesIO()
    changed = 0
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as dst:
        for info in src.infolist():
            b = src.read(info.filename)
            if info.filename.endswith('.class') and not info.filename.startswith('META-INF/versions/') \
                    and len(b) > 8 and b[:4] == b'\xca\xfe\xba\xbe':
                major = (b[6] << 8) | b[7]
                if major > TARGET:
                    b = b[:6] + bytes([TARGET >> 8, TARGET & 0xFF]) + b[8:]
                    changed += 1
            dst.writestr(info, b)
    return out.getvalue(), changed


def main():
    aar, pom, out_dir, version = sys.argv[1:5]
    new_ver = version + '-pp'
    src = zipfile.ZipFile(aar)
    buf = io.BytesIO()
    total = 0
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as dst:
        for info in src.infolist():
            b = src.read(info.filename)
            if info.filename.endswith('.jar'):
                b, n = patch_jar(b)
                total += n
                print('%s: %d class files marked Java 21' % (info.filename, n))
            dst.writestr(info, b)
    if total == 0:
        print('No class file needed a change (already Java 21 or older).')
    base = os.path.join(out_dir, 'com', 'google', 'ai', 'edge', 'litertlm', 'litertlm-android', new_ver)
    os.makedirs(base, exist_ok=True)
    with open(os.path.join(base, 'litertlm-android-%s.aar' % new_ver), 'wb') as f:
        f.write(buf.getvalue())
    with open(pom, encoding='utf-8') as f:
        text = f.read()
    # Only the project's own <version> (the first one after <artifactId>litertlm-android</artifactId>) changes.
    text, n = re.subn(r'(<artifactId>litertlm-android</artifactId>\s*<version>)[^<]+(</version>)',
                      r'\g<1>' + new_ver + r'\g<2>', text, count=1)
    if n != 1:
        sys.exit('Could not find the version in the POM')
    with open(os.path.join(base, 'litertlm-android-%s.pom' % new_ver), 'w', encoding='utf-8') as f:
        f.write(text)
    print('Local LiteRT-LM %s ready in %s' % (new_ver, base))


if __name__ == '__main__':
    main()
