// PRD 第 5 節標準測試資料（第 1～2 步：收支明細、月度預算、台美股分批買入、外幣部位與預設匯率）
import { DEFAULT_FX_RATES, TOTAL_EXPENSE_BUDGET_KEY } from './utils.js';

export function createSampleData() {
  // 5A 收支驗收基準：總收入 65,600 元、總支出 23,630 元、現金結餘 41,970 元
  const transactions = [
    {
      id: 'sample_tx_01',
      date: '2026-12-01',
      type: 'income',
      category: '薪資',
      title: '薪資',
      amount: 65600,
    },
    {
      id: 'sample_tx_02',
      date: '2026-12-03',
      type: 'expense',
      category: '餐飲',
      title: '聚餐',
      amount: 1350,
    },
    {
      id: 'sample_tx_03',
      date: '2026-12-05',
      type: 'expense',
      category: '交通',
      title: '交通',
      amount: 1080,
    },
    {
      id: 'sample_tx_04',
      date: '2026-12-06',
      type: 'expense',
      category: '餐飲',
      title: '晚餐',
      amount: 560,
    },
    {
      id: 'sample_tx_05',
      date: '2026-12-08',
      type: 'expense',
      category: '服飾',
      title: '衣服',
      amount: 680,
    },
    {
      id: 'sample_tx_06',
      date: '2026-12-10',
      type: 'expense',
      category: '娛樂',
      title: '卡拉OK',
      amount: 5000,
    },
    {
      id: 'sample_tx_07',
      date: '2026-12-12',
      type: 'expense',
      category: '禮品',
      title: '聖誕禮物',
      amount: 2960,
    },
    {
      id: 'sample_tx_08',
      date: '2026-12-15',
      type: 'expense',
      category: '居住',
      title: '房租',
      amount: 12000,
    },
  ];

  // 預設月度預算範例（綠燈 <80%、黃燈 >=80%、紅燈 >100%）
  const budgets = {
    [TOTAL_EXPENSE_BUDGET_KEY]: 28000, // 23,630 / 28,000 = 84.4%（黃燈提醒）
    居住: 12000, // 12,000 / 12,000 = 100.0%（黃燈提醒）
    娛樂: 4000, // 5,000 / 4,000 = 125.0%（紅燈警示）
    餐飲: 4000, // 1,910 / 4,000 = 47.8%（綠燈正常）
    禮品: 2500, // 2,960 / 2,500 = 118.4%（紅燈警示）
  };

  // 5B 股票分批買入測試資料（搭配合理預設現價，使用者可隨時手動修改）
  const stocks = [
    {
      id: 'sample_stk_2330',
      symbol: '2330',
      name: '台積電',
      market: 'TW',
      currentPrice: 2210, // 均價 2,150.00 TWD、總股數 10、總成本 21,500 TWD
      lots: [
        {
          id: 'sample_lot_2330_1',
          date: '2026-11-26',
          shares: 10,
          price: 2150,
        },
      ],
    },
    {
      id: 'sample_stk_0050',
      symbol: '0050',
      name: '元大台灣50',
      market: 'TW',
      currentPrice: 94.5, // 均價 91.52 TWD、總股數 825、總成本 75,500 TWD
      lots: [
        {
          id: 'sample_lot_0050_1',
          date: '2026-11-06',
          shares: 650,
          price: 93,
        },
        {
          id: 'sample_lot_0050_2',
          date: '2026-12-15',
          shares: 175,
          price: 86,
        },
      ],
    },
    {
      id: 'sample_stk_mu',
      symbol: 'MU',
      name: '美光',
      market: 'US',
      currentPrice: 705, // 均價 724.17 USD、總股數 120、總成本 86,900 USD
      lots: [
        {
          id: 'sample_lot_mu_1',
          date: '2026-07-29',
          shares: 70,
          price: 770,
        },
        {
          id: 'sample_lot_mu_2',
          date: '2026-11-05',
          shares: 50,
          price: 660,
        },
      ],
    },
  ];

  // 5C 外幣持有測試資料
  const fxHoldings = [
    {
      id: 'sample_fx_usd',
      currency: 'USD',
      amount: 1850,
      note: '外幣活存（美元）',
    },
    {
      id: 'sample_fx_jpy',
      currency: 'JPY',
      amount: 250000,
      note: '日圓備用金',
    },
    {
      id: 'sample_fx_eur',
      currency: 'EUR',
      amount: 5000,
      note: '歐元外幣帳戶',
    },
  ];

  const fxRates = { ...DEFAULT_FX_RATES };

  return { transactions, budgets, stocks, fxHoldings, fxRates };
}
