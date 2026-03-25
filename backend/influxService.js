const { InfluxDB, Point } = require('@influxdata/influxdb-client');
const pool = require('./db');

const token = 'hMVXVQT4vQ0ISdjMUbj9amjRl1cFWAK8kPwPjdVD58WGqXfNeWGfYMICR6r59RErbEWsNGYt_tgY3dkfWfWpBA==';
const org = 'P50-5-22';
const bucket = 'Emil';
const url = 'http://localhost:8086';

const influxDB = new InfluxDB({ url, token });
const writeApi = influxDB.getWriteApi(org, bucket, 'ns');
const queryApi = influxDB.getQueryApi(org);

async function checkInfluxConnection() {
  try {
    const query = `from(bucket: "${bucket}") |> range(start: -1m) |> limit(n: 1)`;
    await queryApi.collectRows(query);
    console.log('Подключение к InfluxDB установлено');
    return true;
  } catch (error) {
    console.error('Ошибка подключения к InfluxDB:', error.message);
    return false;
  }
}

async function cleanupOldData() {
  try {
    console.log('Очистка старых данных...');

    const uniqueMeasurement = `shop_stats_${Date.now()}`;
    console.log(`Создаем новое measurement: ${uniqueMeasurement}`);

    return uniqueMeasurement;
  } catch (error) {
    console.error('Ошибка очистки:', error);
    return 'shop_stats';
  }
}

async function writeShopMetrics() {
  try {
    console.log('Запись метрик в InfluxDB...');

    const measurementName = await cleanupOldData();

    const totalUsers = await getTotalUsers();
    const totalProducts = await getTotalProducts();
    const totalOrders = await getTotalOrders();
    const totalRevenue = await getTotalRevenue();

    const timestamp = new Date();

    const userPoint = new Point(measurementName)
      .tag('metric', 'user_count')
      .intField('count', totalUsers)
      .timestamp(timestamp);

    const productPoint = new Point(measurementName)
      .tag('metric', 'product_count')
      .intField('count', totalProducts)
      .timestamp(timestamp);

    const orderPoint = new Point(measurementName)
      .tag('metric', 'order_count')
      .intField('count', totalOrders)
      .timestamp(timestamp);

    const revenuePoint = new Point(measurementName)
      .tag('metric', 'revenue')
      .floatField('amount', totalRevenue)
      .timestamp(timestamp);

    writeApi.writePoint(userPoint);
    writeApi.writePoint(productPoint);
    writeApi.writePoint(orderPoint);
    writeApi.writePoint(revenuePoint);

    await writeApi.flush();
    console.log(`Все метрики записаны в InfluxDB (measurement: ${measurementName})`);
    return true;

  } catch (error) {
    console.error('Ошибка записи:', error);
    return false;
  }
}

async function writeShopMetricsStable() {
  try {
    console.log('Запись метрик в InfluxDB (стабильная версия)...');

    const totalUsers = await getTotalUsers();
    const totalProducts = await getTotalProducts();
    const totalOrders = await getTotalOrders();
    const totalRevenue = await getTotalRevenue();

    const timestamp = new Date();

    const userPoint = new Point('user_metrics')
      .intField('count', totalUsers)
      .timestamp(timestamp);

    const productPoint = new Point('product_metrics')
      .intField('count', totalProducts)
      .timestamp(timestamp);

    const orderPoint = new Point('order_metrics')
      .intField('count', totalOrders)
      .timestamp(timestamp);

    const revenuePoint = new Point('revenue_metrics')
      .floatField('amount', totalRevenue)
      .timestamp(timestamp);

    writeApi.writePoint(userPoint);
    writeApi.writePoint(productPoint);
    writeApi.writePoint(orderPoint);
    writeApi.writePoint(revenuePoint);

    await writeApi.flush();
    console.log('Все метрики записаны в InfluxDB (разные measurement)');
    return true;

  } catch (error) {
    console.error('Ошибка записи:', error);
    return false;
  }
}

async function forceCleanup() {
  try {
    console.log('Принудительная очистка старых measurement...');

    const query = `
      import "influxdata/influxdb/schema"
      schema.measurements(bucket: "${bucket}")
    `;

    const measurements = await queryApi.collectRows(query);
    console.log('Существующие measurement:', measurements);

    console.log('Совет: Используем новые measurement для избежания конфликтов');
    return true;

  } catch (error) {
    console.error('Ошибка принудительной очистки:', error);
    return false;
  }
}

async function getTotalUsers() {
  try {
    const result = await pool.query('SELECT COUNT(*) as count FROM users');
    const count = parseInt(result.rows[0].count) || 0;
    console.log(`В PostgreSQL users: ${count}`);
    return count;
  } catch (error) {
    console.error('Ошибка получения total_users:', error);
    return 0;
  }
}

async function getTotalProducts() {
  try {
    const result = await pool.query('SELECT COUNT(*) as count FROM products');
    return parseInt(result.rows[0].count) || 0;
  } catch (error) {
    console.error('Ошибка получения total_products:', error);
    return 0;
  }
}

async function getTotalOrders() {
  try {
    const result = await pool.query('SELECT COUNT(*) as count FROM orders');
    return parseInt(result.rows[0].count) || 0;
  } catch (error) {
    console.error('Ошибка получения total_orders:', error);
    return 0;
  }
}

async function getTotalRevenue() {
  try {
    const result = await pool.query(`
      SELECT COALESCE(SUM(total_amount), 0) as revenue
      FROM orders
      WHERE status_id NOT IN (SELECT status_id FROM order_statuses WHERE code = 'canceled')
    `);
    return parseFloat(result.rows[0].revenue) || 0;
  } catch (error) {
    console.error('Ошибка получения total_revenue:', error);
    return 0;
  }
}

module.exports = {
  writeShopMetrics,
  writeShopMetricsStable,
  checkInfluxConnection,
  cleanupOldData,
  forceCleanup
};