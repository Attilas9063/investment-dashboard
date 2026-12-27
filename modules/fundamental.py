"""
fundamental.py - 基本面資料模組
負責：抓取台股每月營收、每季EPS、讀取.txt基本面檔案、提供前端API

資料儲存：
- 月營收 / 季EPS → data/fundamentals_cache.json（獨立快取，可重建）
- .txt基本面檔案 → research/fundamentals/{symbol}_fundamental.txt
"""

import os
import re
import json
import requests as req
import urllib3
from datetime import datetime, date
from flask import Blueprint, request, jsonify
from modules import db

# 關閉上櫃 API SSL 憑證警告
urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

bp = Blueprint('fundamental', __name__, url_prefix='/api/fundamental')

FUNDAMENTALS_DIR = os.path.join(
    os.path.dirname(os.path.dirname(__file__)),
    'research', 'fundamentals'
)

CACHE_PATH = os.path.join(
    os.path.dirname(os.path.dirname(__file__)),
    'data', 'fundamentals_cache.json'
)

MONTHLY_REVENUE_MAX = 24
QUARTERLY_EPS_MAX = 12


# ================================================================
# 快取讀寫
# ================================================================

def read_cache():
    if not os.path.exists(CACHE_PATH):
        return {}
    try:
        with open(CACHE_PATH, 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return {}

def write_cache(data):
    with open(CACHE_PATH, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


# ================================================================
# 判斷上市/上櫃
# ================================================================

def detect_exchange(symbol):
    for prefix in ['tse', 'otc']:
        try:
            url = f'https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch={prefix}_{symbol}.tw&json=1&delay=0'
            r = req.get(url, timeout=5)
            data = r.json()
            arr = data.get('msgArray', [])
            # 確認有資料且代號不為空（tse查詢上櫃股票會回傳空代號的假資料）
            if arr and arr[0].get('c', '') == symbol:
                return prefix
        except Exception:
            pass
    return 'tse'


# ================================================================
# 抓取最新一個月月營收
# ================================================================

def fetch_latest_monthly_revenue(symbol, exchange):
    """從證交所/櫃買 API 抓取最新一個月的月營收"""
    try:
        if exchange == 'tse':
            url = 'https://openapi.twse.com.tw/v1/opendata/t187ap05_L'
            r = req.get(url, headers={'User-Agent': 'Mozilla/5.0'}, timeout=10)
        else:
            url = 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap05_O'
            r = req.get(url, headers={'User-Agent': 'Mozilla/5.0'}, timeout=10, verify=False)
        if r.status_code != 200:
            return None

        data = r.json()
        for item in data:
            if item.get('公司代號') == symbol:
                year_month = item.get('資料年月', '')  # 格式：11504
                revenue_str = item.get('營業收入-當月營收', '0')
                if not year_month or not revenue_str:
                    return None

                roc_year = int(year_month[:3])
                month = int(year_month[3:])
                year = roc_year + 1911
                revenue = int(revenue_str)

                return {
                    'year': year,
                    'month': month,
                    'revenue': revenue,
                    'label': f'{year}/{month:02d}'
                }
    except Exception:
        pass
    return None


# ================================================================
# 抓取季EPS（yfinance）
# ================================================================

def fetch_quarterly_eps_yf(symbol, exchange):
    """用 yfinance 抓取季度EPS，上市用 .TW，上櫃用 .TWO"""
    try:
        import yfinance as yf

        suffix = '.TW' if exchange == 'tse' else '.TWO'
        ticker = yf.Ticker(f'{symbol}{suffix}')
        df = ticker.quarterly_financials

        if df is None or df.empty:
            return []

        if 'Basic EPS' not in df.index:
            return []

        eps_series = df.loc['Basic EPS'].dropna()
        results = []
        for timestamp, eps_val in eps_series.items():
            dt = timestamp.to_pydatetime()
            m = dt.month
            if m == 3:
                q = 1
            elif m == 6:
                q = 2
            elif m == 9:
                q = 3
            else:
                q = 4
            results.append({
                'year': dt.year,
                'quarter': q,
                'eps': round(float(eps_val), 2),
                'label': f'{dt.year}Q{q}'
            })

        results.sort(key=lambda x: (x['year'], x['quarter']))
        return results

    except Exception:
        return []


# ================================================================
# 合併新舊資料（去重 + 限筆數）
# ================================================================

def merge_monthly_revenue(existing, new_item, max_count):
    if not new_item:
        return existing
    merged = {(r['year'], r['month']): r for r in existing}
    merged[(new_item['year'], new_item['month'])] = new_item
    sorted_list = sorted(merged.values(), key=lambda x: (x['year'], x['month']))
    return sorted_list[-max_count:]

def merge_quarterly_eps(existing, new_items, max_count):
    if not new_items:
        return existing
    merged = {(r['year'], r['quarter']): r for r in existing}
    for item in new_items:
        merged[(item['year'], item['quarter'])] = item
    sorted_list = sorted(merged.values(), key=lambda x: (x['year'], x['quarter']))
    return sorted_list[-max_count:]


# ================================================================
# 啟動時自動更新基本面資料
# ================================================================

def auto_update_fundamentals():
    print(f"\n[{datetime.now().strftime('%H:%M:%S')}] 自動更新基本面資料中...")

    db_data = db.read()
    trades_data = db_data.get('trades', [])

    from modules.holdings import calc_holdings
    holding_list = calc_holdings(trades_data)
    tw_holdings = [h for h in holding_list if h['market'] == 'TW']

    cache = read_cache()

    # 清除 db.json 裡舊的 fundamentals 欄位（如果有）
    if 'fundamentals' in db_data:
        del db_data['fundamentals']
        db.write(db_data)

    succeeded = []
    failed = []

    for h in tw_holdings:
        symbol = h['symbol']
        key = f'TW_{symbol}'
        try:
            exchange = detect_exchange(symbol)

            existing = cache.get(key, {})
            existing_monthly = existing.get('monthly_revenue', [])
            existing_quarterly = existing.get('quarterly_eps', [])

            new_monthly = fetch_latest_monthly_revenue(symbol, exchange)
            merged_monthly = merge_monthly_revenue(existing_monthly, new_monthly, MONTHLY_REVENUE_MAX)

            new_quarterly = fetch_quarterly_eps_yf(symbol, exchange)
            merged_quarterly = merge_quarterly_eps(existing_quarterly, new_quarterly, QUARTERLY_EPS_MAX)

            cache[key] = {
                'exchange': exchange,
                'monthly_revenue': merged_monthly,
                'quarterly_eps': merged_quarterly,
                'last_updated': datetime.now().strftime('%Y-%m-%d %H:%M:%S')
            }
            succeeded.append(f'{symbol}（月營收{len(merged_monthly)}筆/季EPS{len(merged_quarterly)}筆）')

        except Exception as e:
            failed.append(symbol)
            print(f"  [{symbol}] 失敗：{e}")

    write_cache(cache)
    print(f"  成功：{', '.join(succeeded) or '無'}")
    if failed:
        print(f"  失敗：{', '.join(failed)}")
    print(f"  完成時間：{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")


# ================================================================
# 讀取 .txt 基本面檔案
# ================================================================

def read_fundamental_txt(symbol):
    path = os.path.join(FUNDAMENTALS_DIR, f'{symbol}_fundamental.txt')
    if not os.path.exists(path):
        return None

    with open(path, 'r', encoding='utf-8') as f:
        content = f.read()

    summary = ''
    summary_match = re.search(r'\[SUMMARY\](.*?)\[END SUMMARY\]', content, re.DOTALL)
    if summary_match:
        summary = summary_match.group(1).strip()

    version = ''
    cutoff = ''
    version_match = re.search(r'版本：(v[\d.]+)', content)
    cutoff_match = re.search(r'資料截止：(\d{4}/\d{2}/\d{2})', content)
    if version_match:
        version = version_match.group(1)
    if cutoff_match:
        cutoff = cutoff_match.group(1)

    return {
        'summary': summary,
        'full_content': content,
        'version': version,
        'cutoff': cutoff,
        'has_data': True
    }


# ================================================================
# 解析 SUMMARY
# ================================================================

def parse_summary(summary):
    result = {}

    grade_match = re.search(r'分級：([ABCD])（(.+?)）', summary)
    if grade_match:
        result['grade'] = grade_match.group(1)
        result['grade_name'] = grade_match.group(2)

    industry_match = re.search(r'產業：(.+?)(?:\s*\||\n|$)', summary)
    if industry_match:
        result['industry'] = industry_match.group(1).strip()

    thesis_match = re.search(r'核心論點：(.+?)(?:\n|$)', summary)
    if thesis_match:
        result['thesis'] = thesis_match.group(1).strip()

    eps_forecast = []
    first_match = re.search(r'FY(\d+)F EPS基本：([\d.]+)元', summary)
    if first_match:
        eps_forecast.append({'year': f'FY{first_match.group(1)}F', 'eps': float(first_match.group(2))})
    subsequent = re.findall(r'FY(\d+)F：([\d.]+)元', summary)
    for y, e in subsequent:
        eps_forecast.append({'year': f'FY{y}F', 'eps': float(e)})
    result['eps_forecast'] = eps_forecast

    scenarios = {}
    for line in summary.split('\n'):
        m = re.match(r'\s*FY(\d+)F\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)', line)
        if m:
            scenarios[f'FY{m.group(1)}F'] = {
                'conservative': float(m.group(2)),
                'base': float(m.group(3)),
                'optimistic': float(m.group(4))
            }
    result['eps_scenarios'] = scenarios

    anchors = {}
    anchor_key_map = {
        '便宜價': 'cheap',
        '偏便宜': 'fair_low',
        '合理價': 'fair',
        '偏貴價': 'fair_high',
        '偏貴':   'fair_high',
        '昂貴價': 'expensive',
    }
    anchor_pattern = re.findall(r'(便宜價|偏便宜|合理價|偏貴價|偏貴|昂貴價)\s*NT\$([\d,]+)（(\d+)x）', summary)
    for label_zh, price_str, pe_str in anchor_pattern:
        key = anchor_key_map.get(label_zh)
        if key and key not in anchors:  # 偏貴/偏貴價避免重複
            anchors[key] = {
                'pe': int(pe_str),
                'price': int(price_str.replace(',', ''))
            }
    result['anchors'] = anchors

    risk_match = re.search(r'主要風險：(.+?)(?:\n|$)', summary)
    if risk_match:
        result['risks'] = [r.strip() for r in risk_match.group(1).split('、')]

    node_match = re.search(r'近期關鍵節點：(.+?)(?:\n|$)', summary)
    if node_match:
        result['key_events'] = [e.strip() for e in node_match.group(1).split('、')]

    return result


# ================================================================
# 從交易紀錄找股票名稱
# ================================================================

def get_stock_name(trades, symbol):
    for t in trades:
        if t.get('symbol') == symbol:
            return t.get('name', symbol)
    return symbol


# ================================================================
# API 路由
# ================================================================

@bp.route('/list', methods=['GET'])
def get_fundamental_list():
    db_data = db.read()
    trades_data = db_data.get('trades', [])
    prices = db_data.get('prices', {})

    from modules.holdings import calc_holdings
    holding_list = calc_holdings(trades_data)
    tw_holdings = [h for h in holding_list if h['market'] == 'TW']

    result = []
    for h in tw_holdings:
        symbol = h['symbol']
        key = f'TW_{symbol}'
        current_price = prices.get(key)

        txt = read_fundamental_txt(symbol)
        parsed = parse_summary(txt['summary']) if txt else {}

        forward_pe = None
        if current_price and parsed.get('eps_forecast'):
            first_eps = parsed['eps_forecast'][0]['eps'] if parsed['eps_forecast'] else None
            if first_eps and first_eps > 0:
                forward_pe = round(current_price / first_eps, 1)

        result.append({
            'symbol': symbol,
            'name': h['name'],
            'market': 'TW',
            'current_price': current_price,
            'forward_pe': forward_pe,
            'has_fundamental': txt is not None,
            'grade': parsed.get('grade'),
            'grade_name': parsed.get('grade_name'),
            'cutoff': txt['cutoff'] if txt else None,
        })

    return jsonify(result)


@bp.route('/<string:symbol>', methods=['GET'])
def get_fundamental_detail(symbol):
    symbol = symbol.upper()
    db_data = db.read()
    prices = db_data.get('prices', {})
    trades_data = db_data.get('trades', [])
    key = f'TW_{symbol}'

    txt = read_fundamental_txt(symbol)
    if not txt:
        return jsonify({'has_data': False, 'symbol': symbol})

    parsed = parse_summary(txt['summary'])
    current_price = prices.get(key)

    cache = read_cache()
    fund_data = cache.get(key, {})
    exchange = fund_data.get('exchange', detect_exchange(symbol))

    stock_name = get_stock_name(trades_data, symbol)

    eps_with_pe = []
    for item in parsed.get('eps_forecast', []):
        pe = round(current_price / item['eps'], 1) if current_price and item['eps'] > 0 else None
        eps_with_pe.append({**item, 'current_pe': pe})

    valuation_matrix = []
    pe_list = [15, 18, 20, 22, 25]
    for item in parsed.get('eps_forecast', []):
        row = {'year': item['year'], 'eps': item['eps'], 'targets': {}}
        for pe in pe_list:
            row['targets'][str(pe)] = round(item['eps'] * pe)
        valuation_matrix.append(row)

    return jsonify({
        'has_data': True,
        'symbol': symbol,
        'name': stock_name,
        'exchange': exchange,
        'exchange_label': '上市' if exchange == 'tse' else '上櫃',
        'version': txt['version'],
        'cutoff': txt['cutoff'],
        'current_price': current_price,
        'grade': parsed.get('grade'),
        'grade_name': parsed.get('grade_name'),
        'industry': parsed.get('industry'),
        'eps_forecast': eps_with_pe,
        'eps_scenarios': parsed.get('eps_scenarios', {}),
        'anchors': parsed.get('anchors', {}),
        'risks': parsed.get('risks', []),
        'key_events': parsed.get('key_events', []),
        'monthly_revenue': fund_data.get('monthly_revenue', []),
        'quarterly_eps': fund_data.get('quarterly_eps', []),
        'valuation_matrix': valuation_matrix,
        'summary': txt['summary'],
        'full_content': txt['full_content'],
        'last_updated': fund_data.get('last_updated'),
    })


@bp.route('/refresh', methods=['POST'])
def refresh_fundamentals():
    import threading
    threading.Thread(target=auto_update_fundamentals, daemon=True).start()
    return jsonify({'ok': True, 'message': '基本面資料更新已在背景執行'})
