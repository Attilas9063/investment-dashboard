"""
alerts.py - 到價通知模組
負責：管理到價通知設定、檢查觸發、發送 Discord 通知
"""

import requests as req
from flask import Blueprint, request, jsonify
from datetime import datetime
from modules import db
from modules.holdings import fetch_tw_price, fetch_us_price

bp = Blueprint('alerts', __name__, url_prefix='/api/alerts')


def get_alerts():
    return db.get('alerts') or []

def save_alerts(alerts):
    data = db.read()
    data['alerts'] = alerts
    db.write(data)


# ── API ──

@bp.route('/', methods=['GET'])
def list_alerts():
    return jsonify(get_alerts())

@bp.route('/', methods=['POST'])
def add_alert():
    body = request.get_json()
    required = ['market', 'symbol', 'name', 'condition', 'price']
    for f in required:
        if f not in body:
            return jsonify({'error': f'缺少欄位：{f}'}), 400

    alerts = get_alerts()
    new_alert = {
        'id':        int(datetime.now().timestamp() * 1000),
        'market':    body['market'],
        'symbol':    body['symbol'],
        'name':      body['name'],
        'condition': body['condition'],   # 'below' 或 'above'
        'price':     float(body['price']),
        'note':      body.get('note', ''),
        'triggered': False,
        'triggered_at': None,
        'created_at': datetime.now().strftime('%Y-%m-%d %H:%M'),
    }
    alerts.append(new_alert)
    save_alerts(alerts)
    return jsonify({'ok': True, 'alert': new_alert})

@bp.route('/<int:alert_id>', methods=['DELETE'])
def delete_alert(alert_id):
    alerts = [a for a in get_alerts() if a['id'] != alert_id]
    save_alerts(alerts)
    return jsonify({'ok': True})

@bp.route('/<int:alert_id>/reset', methods=['POST'])
def reset_alert(alert_id):
    alerts = get_alerts()
    for a in alerts:
        if a['id'] == alert_id:
            a['triggered'] = False
            a['triggered_at'] = None
    save_alerts(alerts)
    return jsonify({'ok': True})


# ── 通知發送 ──

def send_discord(webhook_url, message):
    try:
        req.post(webhook_url, json={'content': message}, timeout=8)
    except Exception as e:
        print(f'  Discord 發送失敗：{e}')


def check_alerts():
    """檢查所有到價通知，由排程呼叫"""
    alerts = get_alerts()
    if not alerts:
        return

    settings = db.get('settings') or {}
    webhook = settings.get('discordWebhook', '')

    changed = False
    for a in alerts:
        if a.get('triggered'):
            continue

        symbol = a['symbol']
        market = a['market']

        # 抓取現價
        try:
            if market == 'TW':
                price = fetch_tw_price(symbol)
            else:
                price = fetch_us_price(symbol)
        except:
            price = None

        if price is None:
            continue

        target   = float(a['price'])
        cond     = a['condition']
        hit      = (cond == 'below' and price <= target) or \
                   (cond == 'above' and price >= target)

        if hit:
            a['triggered']    = True
            a['triggered_at'] = datetime.now().strftime('%Y-%m-%d %H:%M')
            changed = True

            direction = '跌破' if cond == 'below' else '突破'
            msg = (
                f"🔔 **到價通知**\n"
                f"**{a['name']}（{symbol}）** {direction} 目標價\n"
                f"目標：{target:,.2f}　現價：{price:,.2f}\n"
                f"{('備註：' + a['note']) if a['note'] else ''}\n"
                f"時間：{a['triggered_at']}"
            ).strip()

            print(f"  [{symbol}] {direction} {target}，現價 {price}，發送通知")
            if webhook:
                send_discord(webhook, msg)
            else:
                print(f"  Discord Webhook 未設定，略過發送")

    if changed:
        save_alerts(alerts)
