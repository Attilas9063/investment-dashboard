/* al.js：期貨警示規則，取自原程式 futures_alert.js，只把讀欄位改成讀參數 */
function alCalcMA(data, days, endIdx) {
  if (endIdx < days - 1) return null;
  let sum = 0;
  for (let i = endIdx - days + 1; i <= endIdx; i++) sum += data[i].close;
  return sum / days;
}

function alFmt(n) {
  if (Math.abs(n) >= 1e4) return (n / 1e4).toFixed(1) + '萬';
  return n.toFixed(0);
}

function alRun(q) {
  const lots = q.alLots;
  const avgCost = q.alAvgCost;
  const cash = q.alCash;
  const price = q.alPrice;

  if (!price) {
    return { error: '請輸入今日股價' };
  }
  if (!cash) {
    return { error: '請輸入帳戶現金' };
  }

  // 從合約規格欄位讀取（可手動調整）
  const LOT_SIZE = parseFloat(q.alLotSize) || 2000;
  const MAINT_RATE = parseFloat(q.alMaintRate) / 100 || 0.1035;
  const MA_DAYS = 60;

  // 讀取策略參數
  const BULL_CUT = q.alBullCut;
  const BEAR_CUT = q.alBearCut;
  const BULL_ADD = q.alBullAdd;
  const BULL_HB = q.alBullHb;
  const BEAR_HB = q.alBearHb;
  const CUT_PROTECT = (parseFloat(q.alCutProtect) || 15) / 100;
  const BULL_LEV_MAX = parseFloat(q.alBullLev) || 2.5;
  const BEAR_LEV_MAX = parseFloat(q.alBearLev) || 1;
  const DELEV1_THRESHOLD = parseFloat(q.alDelev1Threshold) || null;
  const DELEV2_DAYS = parseFloat(q.alDelev2Days) || null;
  const DELEV2_RANGE = parseFloat(q.alDelev2Range) || null;
  const PURE_PROFIT_R = (parseFloat(q.alPureProfit) || 10) / 100;
  const EXEMPT_DAYS = parseInt(q.alExemptDays) || 30;
  const MAX_LOTS = 99;

  // 計算基本數值
  const maintMargin = price * LOT_SIZE * MAINT_RATE * lots;
  const leverage = cash > 0 ? (price * LOT_SIZE * lots) / cash : 0;
  const safeRatio = lots > 0 && maintMargin > 0 ? cash / maintMargin : 999;
  const floatPnl = (price - avgCost) * lots * LOT_SIZE;
  const costDrop = avgCost > 0 ? (price - avgCost) / avgCost : null;

  // 季線計算
  let ma = null,
    biasFromMA = null,
    aboveDays = 0,
    maTrendUpDays = 0;
  const pd = q.pd || [];
  if (pd.length >= MA_DAYS) {
    ma = alCalcMA(pd, MA_DAYS, pd.length - 1);
    if (ma) {
      biasFromMA = (price - ma) / ma;
      for (let i = pd.length - 1; i >= 0; i--) {
        const iMa = alCalcMA(pd, MA_DAYS, i);
        if (iMa && pd[i].close > iMa) aboveDays++;
        else break;
      }
      for (let i = pd.length - 1; i >= 1; i--) {
        const maCur = alCalcMA(pd, MA_DAYS, i);
        const maPrev = alCalcMA(pd, MA_DAYS, i - 1);
        if (maCur && maPrev && maCur > maPrev) maTrendUpDays++;
        else break;
      }
    }
  }

  // 牛熊狀態

  const isBear = q.bear;
  const cutSteps = isBear ? BEAR_CUT : BULL_CUT;
  const hbSteps = isBear ? BEAR_HB : BULL_HB;

  const signals = [];

  // 1. 建倉訊號（空倉時）
  if (lots === 0) {
    const canBuild = ma && maTrendUpDays >= 5 && price > ma;
    const initLots = ma ? Math.floor(cash / price / LOT_SIZE) : 0;
    signals.push({
      id: 'build',
      title: '建倉條件',
      color: canBuild ? 'green' : 'gray',
      status: canBuild ? ' 條件達標，可建倉' : '等待建倉條件',
      action: canBuild ? `建議建倉 ${initLots} 口（1倍槓桿）` : '尚未滿足：季線連續5天向上 + 股價在季線上方',
      detail: ma
        ? `季線 ${ma.toFixed(0)} 元　股價 ${price.toFixed(0)} 元\n季線連續向上 ${maTrendUpDays} 天（需5天）\n股價${price > ma ? '在' : '低於'}季線上方\n可建倉口數：${initLots} 口`
        : '數據不足，無法計算季線',
    });
    return {
      lots,
      avgCost,
      cash,
      price,
      floatPnl,
      leverage,
      safeRatio,
      maintMargin,
      ma,
      biasFromMA,
      aboveDays,
      maTrendUpDays,
      isBear,
      signals,
      LOT_SIZE,
      MAINT_RATE,
      BULL_LEV_MAX,
      BEAR_LEV_MAX,
    };
  }

  // 2. 熊市強制砍半
  if (isBear) {
    const reduceTarget = Math.ceil(lots / 2);
    signals.push({
      id: 'bear_force',
      title: '熊市狀態',
      color: 'red',
      status: ' 目前為熊市',
      action: lots > 1 ? `若剛切入熊市：強制減至 ${lots - reduceTarget} 口（砍 ${reduceTarget} 口）` : '持倉已低，繼續觀察',
      detail: `熊市策略：只減不加，槓桿上限${BEAR_LEV_MAX}倍\n當前槓桿 ${leverage.toFixed(2)}x（上限${BEAR_LEV_MAX}x）`,
    });
  }

  // 3. 主動減碼保護
  if (costDrop !== null && costDrop <= -CUT_PROTECT) {
    signals.push({
      id: 'cut_protect',
      title: '主動減碼保護',
      color: 'red',
      status: ` 跌幅 ${(costDrop * 100).toFixed(1)}% 觸發`,
      action: '立即減碼 1 口',
      detail: `均成本 ${avgCost.toFixed(0)} 元 → 當前 ${price.toFixed(0)} 元\n跌幅門檻 -${(CUT_PROTECT * 100).toFixed(0)}%`,
    });
  } else if (costDrop !== null && costDrop <= -CUT_PROTECT * 0.8) {
    signals.push({
      id: 'cut_protect',
      title: '主動減碼保護',
      color: 'yellow',
      status: ` 接近門檻（${(costDrop * 100).toFixed(1)}%）`,
      action: '密切注意，接近 -15% 減碼線',
      detail: `均成本 ${avgCost.toFixed(0)} 元 → 當前 ${price.toFixed(0)} 元`,
    });
  }

  // 4. 跌幅減碼（階梯式）
  if (costDrop !== null && avgCost > 0) {
    const triggered = cutSteps.filter((s) => costDrop <= -s.drop);
    const highest = triggered.length > 0 ? triggered[triggered.length - 1] : null;
    if (highest) {
      const reduceLots = Math.max(1, Math.round(lots * highest.pct));
      const afterLots = highest.pct >= 1 ? 0 : lots - reduceLots;
      signals.push({
        id: 'cut_step',
        title: `跌幅減碼（${isBear ? '熊市' : '牛市'}）`,
        color: 'red',
        status: ` 跌幅 ${(costDrop * 100).toFixed(1)}% 觸發第${triggered.length}階`,
        action: highest.pct >= 1 ? '清倉（跌幅達40%）' : `減碼 ${reduceLots} 口 → 剩 ${afterLots} 口`,
        detail: cutSteps
          .map((s, i) => {
            const hit = costDrop <= -s.drop;
            return `${hit ? '' : ''} 跌${(s.drop * 100).toFixed(0)}% 減${(s.pct * 100).toFixed(0)}%${s.pct >= 1 ? ' (清倉)' : ''}`;
          })
          .join('\n'),
      });
    } else if (costDrop < 0) {
      const next = cutSteps.find((s) => costDrop > -s.drop);
      if (next) {
        signals.push({
          id: 'cut_step',
          title: `跌幅狀況（${isBear ? '熊市' : '牛市'}）`,
          color: Math.abs(costDrop) >= next.drop * 0.8 ? 'yellow' : 'gray',
          status: `當前跌幅 ${(costDrop * 100).toFixed(1)}%`,
          action: `距 -${(next.drop * 100).toFixed(0)}% 減碼線還有 ${((next.drop + costDrop) * 100).toFixed(1)}%`,
          detail: cutSteps
            .map((s) => ` 跌${(s.drop * 100).toFixed(0)}% 減${(s.pct * 100).toFixed(0)}%${s.pct >= 1 ? ' (清倉)' : ''}`)
            .join('\n'),
        });
      }
    } else {
      signals.push({
        id: 'cut_step',
        title: '跌幅狀況',
        color: 'green',
        status: `浮盈 +${(costDrop * 100).toFixed(1)}%`,
        action: '無減碼壓力',
        detail: cutSteps
          .map((s) => ` 跌${(s.drop * 100).toFixed(0)}% 減${(s.pct * 100).toFixed(0)}%${s.pct >= 1 ? ' (清倉)' : ''}`)
          .join('\n'),
      });
    }
  }

  // 5. 高乖離減碼
  if (ma && biasFromMA !== null) {
    const triggered = hbSteps.filter((s) => biasFromMA >= s.trigger);
    const highest = triggered.length > 0 ? triggered[triggered.length - 1] : null;
    if (highest) {
      const reduceLots = Math.max(1, Math.round(lots * highest.pct));
      signals.push({
        id: 'hb',
        title: `高乖離減碼（${isBear ? '熊市' : '牛市'}）`,
        color: 'red',
        status: ` 正乖離 +${(biasFromMA * 100).toFixed(1)}% 超標`,
        action: `減碼 ${reduceLots} 口 → 剩 ${lots - reduceLots} 口`,
        detail:
          `季線 ${ma.toFixed(0)} 元，當前乖離 +${(biasFromMA * 100).toFixed(1)}%\n` +
          hbSteps
            .map((s, i) => `${biasFromMA >= s.trigger ? '' : ''} 乖離+${(s.trigger * 100).toFixed(0)}% 減${(s.pct * 100).toFixed(0)}%`)
            .join('\n'),
      });
    } else if (biasFromMA > 0) {
      const next = hbSteps.find((s) => biasFromMA < s.trigger);
      signals.push({
        id: 'hb',
        title: '高乖離狀況',
        color: next && biasFromMA >= next.trigger * 0.8 ? 'yellow' : 'gray',
        status: `正乖離 +${(biasFromMA * 100).toFixed(1)}%`,
        action: next ? `距 +${(next.trigger * 100).toFixed(0)}% 減碼線還有 ${((next.trigger - biasFromMA) * 100).toFixed(1)}%` : '乖離正常',
        detail: hbSteps.map((s) => ` 乖離+${(s.trigger * 100).toFixed(0)}% 減${(s.pct * 100).toFixed(0)}%`).join('\n'),
      });
    } else {
      signals.push({
        id: 'hb',
        title: '高乖離狀況',
        color: 'gray',
        status: `負乖離 ${(biasFromMA * 100).toFixed(1)}%`,
        action: '無高乖離減碼壓力',
        detail: hbSteps.map((s) => ` 乖離+${(s.trigger * 100).toFixed(0)}% 減${(s.pct * 100).toFixed(0)}%`).join('\n'),
      });
    }
  }

  // 6. 加碼條件（牛市才有）
  if (!isBear && ma && biasFromMA !== null) {
    if (price > ma) {
      const eligible = BULL_ADD.filter((s) => biasFromMA <= s.bias);
      const best = eligible.length > 0 ? eligible[eligible.length - 1] : null;
      if (best && lots < MAX_LOTS) {
        const addLots = Math.max(1, Math.round(lots * best.pct));
        const addAfter = Math.min(lots + addLots, MAX_LOTS);
        const ready = aboveDays >= best.interval;
        signals.push({
          id: 'add',
          title: '加碼條件',
          color: ready ? 'green' : 'yellow',
          status: ready ? ` 加碼條件達標` : ` 接近加碼（站穩中）`,
          action: ready ? `可加碼 ${addLots} 口 → 共 ${addAfter} 口` : `站穩季線 ${aboveDays} 天（需 ${best.interval} 天）`,
          detail: `距季線 ${(biasFromMA * 100).toFixed(1)}%（門檻 ${(best.bias * 100).toFixed(0)}% 以內）\n站穩 ${aboveDays} 天（需 ${best.interval} 天）\n加碼 ${(best.pct * 100).toFixed(0)}% 持倉 = ${addLots} 口`,
        });
      } else if (lots >= MAX_LOTS) {
        signals.push({
          id: 'add',
          title: '加碼條件',
          color: 'gray',
          status: `已達最大倉位 ${MAX_LOTS} 口`,
          action: '無需加碼',
          detail: `最大持倉上限 ${MAX_LOTS} 口`,
        });
      } else {
        signals.push({
          id: 'add',
          title: '加碼條件',
          color: 'gray',
          status: `股價距季線 ${(biasFromMA * 100).toFixed(1)}%`,
          action: `等待靠近季線（距離需在15%以內）`,
          detail: `季線 ${ma.toFixed(0)} 元，當前乖離 +${(biasFromMA * 100).toFixed(1)}%`,
        });
      }
    } else {
      const negBias = Math.abs(biasFromMA);
      const isPriceRising = pd.length >= 2 && price > pd[pd.length - 2]?.close;
      if (negBias > 0.1 && isPriceRising && lots < MAX_LOTS) {
        signals.push({
          id: 'add',
          title: '均值回歸加碼（情境C）',
          color: 'yellow',
          status: ` 負乖離 ${(biasFromMA * 100).toFixed(1)}%，股價回升中`,
          action: `可考慮加碼 1 口，押注均值回歸（失敗即減回）`,
          detail: `季線 ${ma.toFixed(0)} 元，當前 ${price.toFixed(0)} 元\n負乖離 ${(negBias * 100).toFixed(1)}%，今日收紅\n若加碼後漲不破季線 → 立即減回`,
        });
      } else {
        signals.push({
          id: 'add',
          title: '加碼條件',
          color: 'gray',
          status: `股價在季線下方（${(biasFromMA * 100).toFixed(1)}%）`,
          action: '不加碼，等待站回季線上方',
          detail: `季線 ${ma.toFixed(0)} 元，當前 ${price.toFixed(0)} 元`,
        });
      }
    }
  }

  // 7. 去槓桿條件
  if (lots > 0 && ma) {
    const targetLots1x = Math.max(1, Math.floor(cash / (price * LOT_SIZE)));
    const needDelev = lots > targetLots1x;

    // 條件一：快速觸發
    if (DELEV1_THRESHOLD && biasFromMA <= -DELEV1_THRESHOLD / 100) {
      signals.push({
        id: 'delev',
        title: ' 去槓桿（條件一）',
        color: 'red',
        status: ` 股價跌破季線下方 ${Math.abs(biasFromMA * 100).toFixed(1)}%（門檻 ${DELEV1_THRESHOLD}%）`,
        action: needDelev ? `立刻減碼至 ${targetLots1x} 口（1.0倍槓桿）` : '已在1.0倍以下，無需操作',
        detail: `季線 ${ma.toFixed(0)} 元，當前 ${price.toFixed(0)} 元
跌破季線 ${Math.abs(biasFromMA * 100).toFixed(1)}%，觸發去槓桿`,
      });
    }

    // 條件二：緩跌觸發（需要歷史資料判斷）
    if (DELEV2_DAYS && DELEV2_RANGE) {
      const rangeLimit = -DELEV2_RANGE / 100;
      // 找出最近連續在季線下方RANGE%區間內的天數
      let daysInZone = 0;
      let zoneHigh = -Infinity,
        zoneLow = Infinity;
      for (let k = pd.length - 1; k >= 0 && daysInZone < DELEV2_DAYS; k--) {
        if (!pd[k]?.ma) break;
        const kb = (pd[k].close - pd[k].ma) / pd[k].ma;
        if (kb < 0 && kb >= rangeLimit) {
          daysInZone++;
          if (pd[k].close > zoneHigh) zoneHigh = pd[k].close;
          if (pd[k].close < zoneLow) zoneLow = pd[k].close;
        } else {
          break;
        }
      }
      if (daysInZone >= DELEV2_DAYS) {
        const midLine = (zoneHigh + zoneLow) / 2;
        if (price <= midLine) {
          signals.push({
            id: 'delev2',
            title: ' 去槓桿（條件二）',
            color: 'red',
            status: ` 在季線下方區間游走 ${daysInZone} 天，收盤 ${price.toFixed(0)} ≤ 中線 ${midLine.toFixed(0)}`,
            action: needDelev ? `立刻減碼至 ${targetLots1x} 口（1.0倍槓桿）` : '已在1.0倍以下，無需操作',
            detail: `觀察期間最高 ${zoneHigh.toFixed(0)}，最低 ${zoneLow.toFixed(0)}，中線 ${midLine.toFixed(0)}
連續 ${daysInZone} 天在季線下方${DELEV2_RANGE}%以內`,
          });
        }
      }
    }
  }

  // 8. 保證金安全
  signals.push({
    id: 'margin',
    title: '保證金安全',
    color: safeRatio >= 3 ? 'green' : safeRatio >= 1.5 ? 'yellow' : 'red',
    status:
      safeRatio >= 3
        ? ` 充裕（${safeRatio.toFixed(1)}x）`
        : safeRatio >= 1.5
          ? ` 尚可（${safeRatio.toFixed(1)}x）`
          : ` 偏低（${safeRatio.toFixed(1)}x）`,
    action: safeRatio >= 3 ? '安全' : safeRatio >= 1.5 ? '注意現金水位' : '考慮減碼，勿補保證金',
    detail: `現金 ${alFmt(cash)}\n維持保證金 ${alFmt(maintMargin)}\n安全倍數 ${safeRatio.toFixed(2)}x`,
  });

  return {
    lots,
    avgCost,
    cash,
    price,
    floatPnl,
    leverage,
    safeRatio,
    maintMargin,
    ma,
    biasFromMA,
    aboveDays,
    maTrendUpDays,
    isBear,
    signals,
    LOT_SIZE,
    MAINT_RATE,
    BULL_LEV_MAX,
    BEAR_LEV_MAX,
  };
}
