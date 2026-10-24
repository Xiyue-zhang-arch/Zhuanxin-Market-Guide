#!/usr/bin/env bash
# 由原始单页快照重建 index.html：主题层 + 三维 + 视图三处补丁
set -e
cd "$(dirname "$0")"
cp data/base.html index.html
python3 inject.py
python3 patch3d.py
python3 patch_views.py
echo "build done: $(wc -c < index.html) bytes"
