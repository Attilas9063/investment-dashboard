"""
news.py - 新聞模組
負責：抓取持股相關新聞（Google News RSS / Yahoo Finance / 鉅亨網 / MoneyDJ / 經濟日報 / 工商時報）
"""

import requests
from bs4 import BeautifulSoup
from flask import Blueprint, jsonify
from modules import db
from modules.holdings import calc_holdings
import urllib.parse

bp = Blueprint('news', __name__, url_prefix='/api/news')

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) '
                  'AppleWebKit/537.36 (KHTML, like Gecko) '
                  'Chrome/120.0.0.0 Safari/537.36',
    'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
}

STOCK_NAMES = {}  # 快取：symbol → name


def get_holdings():
    """取得目前持股清單"""
    data = db.read()
    trades = data.get('trades', [])
    holdings = calc_holdings(trades)
    result = []
    for h in holdings:
        result.append({
            'symbol': h['symbol'],
            'market': h['market'],
            'name':   h.get('name', h['symbol']),
        })
    return result


def fetch_google_news(symbol, name, market):
    """Google News RSS - 中英文混合"""
    items = []
    try:
        # 中文查詢
        queries = [name] if market == 'TW' else [symbol, name]
        for q in queries:
            encoded = urllib.parse.quote(q)
            url = f'https://news.google.com/rss/search?q={encoded}&hl=zh-TW&gl=TW&ceid=TW:zh-Hant'
            r = requests.get(url, headers=HEADERS, timeout=10)
            soup = BeautifulSoup(r.text, 'xml')
            for item in soup.select('item')[:5]:
                title = item.find('title')
                link  = item.find('link')
                pubdate = item.find('pubDate')
                source = item.find('source')
                if title and link:
                    items.append({
                        'title':  title.text.strip(),
                        'url':    link.text.strip(),
                        'date':   pubdate.text[:16] if pubdate else '',
                        'source': source.text.strip() if source else 'Google News',
                    })
        # 英文查詢（美股加英文名）
        if market == 'US':
            encoded = urllib.parse.quote(symbol)
            url = f'https://news.google.com/rss/search?q={encoded}+stock&hl=en-US&gl=US&ceid=US:en'
            r = requests.get(url, headers=HEADERS, timeout=10)
            soup = BeautifulSoup(r.text, 'xml')
            for item in soup.select('item')[:5]:
                title = item.find('title')
                link  = item.find('link')
                pubdate = item.find('pubDate')
                source = item.find('source')
                if title and link:
                    items.append({
                        'title':  title.text.strip(),
                        'url':    link.text.strip(),
                        'date':   pubdate.text[:16] if pubdate else '',
                        'source': source.text.strip() if source else 'Google News',
                    })
    except Exception as e:
        print(f'  [Google News] 失敗: {e}')
    return items


def fetch_yahoo_finance_news(symbol, market):
    """Yahoo Finance 新聞"""
    items = []
    try:
        ticker = f'{symbol}.TW' if market == 'TW' else symbol
        url = f'https://finance.yahoo.com/quote/{ticker}/news/'
        r = requests.get(url, headers=HEADERS, timeout=10)
        soup = BeautifulSoup(r.text, 'lxml')
        for article in soup.select('h3 a, h2 a')[:8]:
            title = article.text.strip()
            href  = article.get('href', '')
            if not title or len(title) < 5:
                continue
            if href.startswith('/'):
                href = 'https://finance.yahoo.com' + href
            items.append({
                'title':  title,
                'url':    href,
                'date':   '',
                'source': 'Yahoo Finance',
            })
    except Exception as e:
        print(f'  [Yahoo Finance] 失敗: {e}')
    return items


def fetch_cnyes_news(symbol, market):
    """鉅亨網新聞（台股）"""
    if market != 'TW':
        return []
    items = []
    try:
        url = f'https://news.cnyes.com/news/cat/twstock?stockId={symbol}'
        r = requests.get(url, headers=HEADERS, timeout=10)
        soup = BeautifulSoup(r.text, 'lxml')
        for a in soup.select('a[href*="/news/id/"]')[:8]:
            title = a.text.strip()
            href  = a.get('href', '')
            if not title or len(title) < 5:
                continue
            if href.startswith('/'):
                href = 'https://news.cnyes.com' + href
            items.append({
                'title':  title,
                'url':    href,
                'date':   '',
                'source': '鉅亨網',
            })
    except Exception as e:
        print(f'  [鉅亨網] 失敗: {e}')
    return items


def fetch_moneydj_news(symbol, market):
    """MoneyDJ 新聞（台股）"""
    if market != 'TW':
        return []
    items = []
    try:
        url = f'https://www.moneydj.com/MDJS/News/newslist?a=STOCK&b={symbol}'
        r = requests.get(url, headers=HEADERS, timeout=10)
        soup = BeautifulSoup(r.text, 'lxml')
        for a in soup.select('a[href*="newsid"]')[:8]:
            title = a.text.strip()
            href  = a.get('href', '')
            if not title or len(title) < 5:
                continue
            if href.startswith('/'):
                href = 'https://www.moneydj.com' + href
            items.append({
                'title':  title,
                'url':    href,
                'date':   '',
                'source': 'MoneyDJ',
            })
    except Exception as e:
        print(f'  [MoneyDJ] 失敗: {e}')
    return items


def fetch_udn_news(name, market):
    """經濟日報新聞"""
    items = []
    try:
        q = urllib.parse.quote(name)
        url = f'https://money.udn.com/search/result/1001/{q}'
        r = requests.get(url, headers=HEADERS, timeout=10)
        soup = BeautifulSoup(r.text, 'lxml')
        for a in soup.select('.story__headline a, h2 a, h3 a')[:8]:
            title = a.text.strip()
            href  = a.get('href', '')
            if not title or len(title) < 5:
                continue
            if href.startswith('/'):
                href = 'https://money.udn.com' + href
            items.append({
                'title':  title,
                'url':    href,
                'date':   '',
                'source': '經濟日報',
            })
    except Exception as e:
        print(f'  [經濟日報] 失敗: {e}')
    return items


def fetch_ctee_news(name, market):
    """工商時報新聞"""
    items = []
    try:
        q = urllib.parse.quote(name)
        url = f'https://ctee.com.tw/?s={q}'
        r = requests.get(url, headers=HEADERS, timeout=10)
        soup = BeautifulSoup(r.text, 'lxml')
        for a in soup.select('.entry-title a, h2 a, h3 a')[:8]:
            title = a.text.strip()
            href  = a.get('href', '')
            if not title or len(title) < 5:
                continue
            items.append({
                'title':  title,
                'url':    href,
                'date':   '',
                'source': '工商時報',
            })
    except Exception as e:
        print(f'  [工商時報] 失敗: {e}')
    return items


def dedupe(items):
    """去除重複標題"""
    seen = set()
    result = []
    for item in items:
        key = item['title'][:30]
        if key not in seen:
            seen.add(key)
            result.append(item)
    return result


# ── API ──

@bp.route('/holdings', methods=['GET'])
def list_holdings():
    """取得持股清單（供新聞首頁顯示卡片）"""
    holdings = get_holdings()
    return jsonify(holdings)


@bp.route('/<market>/<symbol>', methods=['GET'])
def get_news(market, symbol):
    """取得指定持股的新聞"""
    holdings = get_holdings()
    name = symbol
    for h in holdings:
        if h['symbol'] == symbol and h['market'] == market:
            name = h.get('name', symbol)
            break

    print(f'  [新聞] 抓取 {symbol}（{name}）...')

    all_items = []
    all_items += fetch_google_news(symbol, name, market)
    all_items += fetch_yahoo_finance_news(symbol, market)
    all_items += fetch_cnyes_news(symbol, market)
    all_items += fetch_moneydj_news(symbol, market)
    all_items += fetch_udn_news(name, market)
    all_items += fetch_ctee_news(name, market)

    all_items = dedupe(all_items)

    print(f'  [新聞] 共取得 {len(all_items)} 筆')
    return jsonify({
        'symbol': symbol,
        'market': market,
        'name':   name,
        'count':  len(all_items),
        'items':  all_items,
    })
