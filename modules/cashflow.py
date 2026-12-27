"""
cashflow.py - 資金異動模組
負責：記錄存入/提取，自動計算現金餘額流水帳
"""

import time
from flask import Blueprint, request, jsonify
from modules import db

bp = Blueprint('cashflow', __name__, url_prefix='/api/cashflow')


def calc_cash_balance(data):
    """計算現金餘額"""
    rate = float(data.get('settings', {}).get('usdRate', 32))
    cash = 0.0
    for c in data.get('cashflows', []):
        cash += c['amount'] if c['type'] == 'in' else -c['amount']
    for t in data.get('trades', []):
        m = rate if t['market'] == 'US' else 1
        gross = t['shares'] * t['price'] * m
        fee = t.get('fee', 0) * m
        tax = t.get('tax', 0) * m
        adj = t.get('adjustment', 0) * m
        if t['dir'] == 'sell':
            cash += gross - fee - tax - adj
        else:
            cash -= gross + fee + adj
    return round(cash, 0)


def build_ledger(data):
    """建立現金流水帳（含買賣交易自動項目）"""
    rate = float(data.get('settings', {}).get('usdRate', 32))
    entries = []

    for c in data.get('cashflows', []):
        entries.append({
            'date': c['date'],
            'type': '存入' if c['type'] == 'in' else '提取',
            'source': '手動',
            'amount': c['amount'] if c['type'] == 'in' else -c['amount'],
            'note': c.get('note', ''),
            'id': c['id'],
            'deletable': True
        })

    for t in data.get('trades', []):
        m = rate if t['market'] == 'US' else 1
        gross = t['shares'] * t['price'] * m
        fee = t.get('fee', 0) * m
        tax = t.get('tax', 0) * m
        adj = t.get('adjustment', 0) * m
        if t['dir'] == 'sell':
            net = gross - fee - tax - adj
        else:
            net = -(gross + fee + adj)
        entries.append({
            'date': t['date'],
            'type': '賣股收入' if t['dir'] == 'sell' else '買股支出',
            'source': t['market'] + ' ' + t['symbol'],
            'amount': round(net, 0),
            'note': t.get('name', ''),
            'deletable': False
        })

    entries.sort(key=lambda e: e['date'])
    running = 0.0
    for e in entries:
        running += e['amount']
        e['balance'] = round(running, 0)

    entries.reverse()
    return entries


@bp.route('/', methods=['GET'])
def get_cashflow():
    """取得現金流水帳"""
    data = db.read()
    return jsonify({
        'ledger': build_ledger(data),
        'balance': calc_cash_balance(data)
    })


@bp.route('/', methods=['POST'])
def add_cashflow():
    """新增資金異動（存入或提取）"""
    body = request.get_json()
    if not body.get('date') or not body.get('amount') or float(body['amount']) <= 0:
        return jsonify({'error': '請填寫日期與金額'}), 400

    data = db.read()
    entry = {
        'id': int(time.time() * 1000),
        'date': body['date'],
        'type': body.get('type', 'in'),
        'amount': float(body['amount']),
        'note': body.get('note', '')
    }
    data['cashflows'].append(entry)
    db.write(data)
    return jsonify({'ok': True, 'entry': entry})


@bp.route('/<int:entry_id>', methods=['DELETE'])
def delete_cashflow(entry_id):
    """刪除指定資金異動"""
    data = db.read()
    before = len(data['cashflows'])
    data['cashflows'] = [c for c in data['cashflows'] if c['id'] != entry_id]
    if len(data['cashflows']) == before:
        return jsonify({'error': '找不到此紀錄'}), 404
    db.write(data)
    return jsonify({'ok': True})
