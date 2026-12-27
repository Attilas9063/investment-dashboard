"""
db.py - 資料庫讀寫工具
所有模組透過此檔案統一讀寫 data/db.json
"""

import json
import os

DB_PATH = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'data', 'db.json')

def read():
    """讀取整個資料庫"""
    with open(DB_PATH, 'r', encoding='utf-8') as f:
        return json.load(f)

def write(data):
    """寫入整個資料庫"""
    with open(DB_PATH, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

def get(key):
    """讀取指定欄位"""
    return read().get(key)

def set_key(key, value):
    """寫入指定欄位"""
    data = read()
    data[key] = value
    write(data)
