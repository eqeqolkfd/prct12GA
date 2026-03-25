const promClient = require('prom-client');
const db = require('../db');
const fs = require('fs');
const path = require('path');

const METRICS_FILE = path.join(__dirname, 'metrics-state.json');

const register = new promClient.Registry();

register.setDefaultLabels({
  app: 'shop-backend'
});


promClient.collectDefaultMetrics({
  register,
  prefix: 'shop_'
});

const httpRequestCounter = new promClient.Counter({
  name: 'shop_http_requests_total',
  help: 'Общее количество HTTP запросов',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register]
});

const httpRequestDuration = new promClient.Histogram({
  name: 'shop_http_request_duration_seconds',
  help: 'Длительность HTTP запросов в секундах',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.01, 0.05, 0.1, 0.5, 1, 2, 5],
  registers: [register]
});

const metricsState = {
  counters: new Map(),
  histograms: new Map()
};

function loadMetricsFromFile() {
  try {
    if (fs.existsSync(METRICS_FILE)) {
      const data = fs.readFileSync(METRICS_FILE, 'utf8');
      const metrics = JSON.parse(data);
      
      if (metrics.counters) {
        metricsState.counters = new Map(Object.entries(metrics.counters));
      }
      
      if (metrics.histograms) {
        metricsState.histograms = new Map(Object.entries(metrics.histograms));
      }
      
      metricsState.counters.forEach((value, key) => {
        const labels = JSON.parse(key);
        httpRequestCounter.inc(labels, value);
      });
      
      metricsState.histograms.forEach((data, key) => {
        const labels = JSON.parse(key);
        data.observations.forEach(duration => {
          httpRequestDuration.observe(labels, duration);
        });
      });
      
      console.log('Метрики загружены из файла');
    }
  } catch (error) {
    console.error('Ошибка загрузки метрик:', error);
  }
}

function saveMetricsToFile() {
  try {
    const metrics = {
      counters: Object.fromEntries(metricsState.counters),
      histograms: Object.fromEntries(metricsState.histograms),
      timestamp: new Date().toISOString()
    };
    
    fs.writeFileSync(METRICS_FILE, JSON.stringify(metrics, null, 2));
  } catch (error) {
    console.error('Ошибка сохранения метрик:', error);
  }
}

loadMetricsFromFile();

const totalUsersGauge = new promClient.Gauge({
  name: 'shop_total_users',
  help: 'Общее количество зарегистрированных пользователей',
  registers: [register]
});

const totalProductsGauge = new promClient.Gauge({
  name: 'shop_total_products',
  help: 'Общее количество товаров в магазине',
  registers: [register]
});

const totalOrdersGauge = new promClient.Gauge({
  name: 'shop_total_orders',
  help: 'Общее количество заказов',
  registers: [register]
});

const totalRevenue = new promClient.Gauge({
  name: 'shop_total_revenue',
  help: 'Общая сумма всех заказов (выручка)',
  registers: [register]
});

async function updateCustomMetrics() {
  try {
    const usersResult = await db.query('SELECT COUNT(*) as count FROM users');
    totalUsersGauge.set(parseInt(usersResult.rows[0].count));

    const productsResult = await db.query('SELECT COUNT(*) as count FROM products');
    totalProductsGauge.set(parseInt(productsResult.rows[0].count));

    const ordersResult = await db.query('SELECT COUNT(*) as count FROM orders');
    totalOrdersGauge.set(parseInt(ordersResult.rows[0].count));

    const revenueResult = await db.query('SELECT COALESCE(SUM(total_amount), 0) as revenue FROM orders');
    totalRevenue.set(parseFloat(revenueResult.rows[0].revenue));

    console.log('Кастомные метрики обновлены');
  } catch (error) {
    console.error('Ошибка обновления метрик:', error);
  }
}

function metricsMiddleware(req, res, next) {
  const start = Date.now();

  res.on('finish', () => {
    const duration = (Date.now() - start) / 1000;
    const route = req.route ? req.route.path : req.path;

    const labels = {
      method: req.method,
      route: route,
      status_code: res.statusCode
    };
    
    const labelKey = JSON.stringify(labels);
    
    const currentCount = metricsState.counters.get(labelKey) || 0;
    metricsState.counters.set(labelKey, currentCount + 1);
    
    if (!metricsState.histograms.has(labelKey)) {
      metricsState.histograms.set(labelKey, { observations: [] });
    }
    metricsState.histograms.get(labelKey).observations.push(duration);

    httpRequestCounter.inc(labels);
    httpRequestDuration.observe(labels, duration);
    
    saveMetricsToFile();
  });
  next();
}

module.exports = {
  register,
  updateCustomMetrics,
  metricsMiddleware,
  httpRequestCounter,
  httpRequestDuration,
  totalUsersGauge,
  totalProductsGauge,
  totalOrdersGauge,
  totalRevenue
};




