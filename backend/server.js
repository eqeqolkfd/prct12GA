const express = require('express');
const cors = require('cors');
require('dotenv').config();

const productsRoutes = require('./features/products/products.routes');
const ordersRoutes = require('./features/orders/orders.routes');
const paymentsRoutes = require('./features/payments/payments.routes');
const auditRoutes = require('./features/audit/audit.routes');
const uploadRoutes = require('./features/upload/upload.routes');
const categoriesRoutes = require('./features/categories/categories.routes');
const manufacturersRoutes = require('./features/manufacturers/manufacturers.routes');
const backupRoutes = require('./features/backup/backup.routes');

const { register, updateCustomMetrics, metricsMiddleware } = require('./utils/metrics');

const {
  writeShopMetrics,
  writeShopMetricsStable,
  checkInfluxConnection,
  forceCleanup
} = require('./influxService');

const app = express();
const PORT = Number(process.env.PORT || 5000);

const usersRoutes = require('./features/users/users.routes');

app.use(cors());
app.use(express.json());

app.use(metricsMiddleware);

app.get('/', (_req, res) => res.send('API сервер работает!'));

app.get('/metrics', async (req, res) => {
  try {
    await updateCustomMetrics();

    res.setHeader('Content-Type', register.contentType);

    const metrics = await register.metrics();
    res.send(metrics);
  } catch (error) {
    console.error('Ошибка получения метрик:', error);
    res.status(500).send('Ошибка получения метрик');
  }
});

app.post('/api/update-metrics', async (req, res) => {
  try {
    const result = await writeShopMetrics();
    if (result) {
      res.json({ success: true, message: 'Метрики обновлены в InfluxDB' });
    } else {
      res.status(500).json({ success: false, message: 'Ошибка при записи метрик' });
    }
  } catch (error) {
    console.error('Ошибка обновления метрик:', error);
    res.status(500).json({ success: false, message: 'Ошибка обновления метрик' });
  }
});

app.get('/api/check-influx', async (req, res) => {
  try {
    const isConnected = await checkInfluxConnection();
    res.json({
      success: isConnected,
      message: isConnected ? 'InfluxDB подключен' : 'InfluxDB не доступен',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Ошибка проверки InfluxDB:', error);
    res.status(500).json({ success: false, message: 'Ошибка проверки подключения' });
  }
});

app.post('/api/update-metrics-separate', async (req, res) => {
  try {
    await writeShopMetrics();
    res.json({ success: true, message: 'Отдельные метрики обновлены в InfluxDB' });
  } catch (error) {
    console.error('Ошибка обновления отдельных метрик:', error);
    res.status(500).json({ success: false, message: 'Ошибка обновления метрик' });
  }
});

app.post('/api/cleanup-metrics', async (req, res) => {
  try {
    const result = await forceCleanup();
    if (result) {
      res.json({ success: true, message: 'Очистка выполнена успешно' });
    } else {
      res.status(500).json({ success: false, message: 'Ошибка при очистке' });
    }
  } catch (error) {
    console.error('Ошибка очистки метрик:', error);
    res.status(500).json({ success: false, message: 'Ошибка очистки метрик' });
  }
});

app.post('/api/update-metrics-stable', async (req, res) => {
  try {
    const result = await writeShopMetricsStable();
    if (result) {
      res.json({ success: true, message: 'Метрики обновлены (стабильная версия)' });
    } else {
      res.status(500).json({ success: false, message: 'Ошибка при записи метрик' });
    }
  } catch (error) {
    console.error('Ошибка обновления метрик:', error);
    res.status(500).json({ success: false, message: 'Ошибка обновления метрик' });
  }
});

app.use('/api/users', usersRoutes);
app.use('/api/products', productsRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/categories', categoriesRoutes);
app.use('/api/manufacturers', manufacturersRoutes);
app.use('/api/backup', backupRoutes);

app.use((error, req, res, _next) => {
  console.error('🚨 Глобальная ошибка:', error);
  res.status(500).json({
    success: false,
    message: 'Внутренняя ошибка сервера',
    error: error.message
  });
});

app.use((req, res) => {
  console.log('❌ Несуществующий маршрут:', req.method, req.originalUrl);
  res.status(404).json({
    success: false,
    message: 'Маршрут не найден'
  });
});

const UPDATE_INTERVAL = 30 * 1000;

function startMetricsAutoUpdate() {
  console.log('🔄 Запуск автоматического обновления метрик...');

  checkInfluxConnection().then(isConnected => {
    if (isConnected) {
      writeShopMetricsStable();

      setInterval(async () => {
        try {
          console.log('🔄 Автоматическое обновление метрик...');
          await writeShopMetricsStable();
        } catch (error) {
          console.error('❌ Ошибка автоматического обновления метрик:', error);
        }
      }, UPDATE_INTERVAL);
      console.log(`✅ Автоматическое обновление метрик настроено (интервал: ${UPDATE_INTERVAL / 1000 / 60} минут)`);
    } else {
      console.error('❌ Не удалось подключиться к InfluxDB. Автоматическое обновление отключено.');
    }
  });
}

if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`🚀 Server is running on http://localhost:${PORT}`);
    console.log(`🔑 JWT_SECRET установлен: ${!!process.env.JWT_SECRET}`);
    startMetricsAutoUpdate();
  });
}

module.exports = app;