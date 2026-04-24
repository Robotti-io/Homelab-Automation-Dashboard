const fs = require('fs');
const path = require('path');
const express = require('express');
const { security } = require('./middleware');
const routes = require('./routes');
const scheduledJobsService = require('./services/scheduledJobs');

const app = express();
const PORT = process.env.PORT || 3000;
const JSON_BODY_LIMIT = process.env.JSON_BODY_LIMIT || '5mb';
const clientDistPath = path.join(process.cwd(), 'dist');
const clientIndexPath = path.join(clientDistPath, 'index.html');
const hasBuiltClient = fs.existsSync(clientIndexPath);

app.use(express.json({ limit: JSON_BODY_LIMIT }));
app.use(security());

if (hasBuiltClient) {
  app.use('/', express.static(clientDistPath));
}


app.use('/api/gitlab', routes.gitlab);
app.use('/api/github', routes.github);
app.use('/api/azure', routes.azure);
app.use('/api/m365', routes.m365);
app.use('/api/namecheap', routes.namecheap);
app.use('/api/wave', routes.wave);
app.use('/api/rabbitmq', routes.rabbitmq);
app.use('/api/inventory', routes.inventory);
app.use('/api/scheduled-jobs', routes.scheduledJobs);

app.use((error, req, res, next) => {
  if (error && error.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      error: `Request body exceeds the configured JSON limit of ${JSON_BODY_LIMIT}.`,
    });
  }

  return next(error);
});

app.use('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

if (hasBuiltClient) {
  app.get(/^(?!\/api(?:\/|$)|\/health(?:\/|$)).*/, (req, res) => {
    res.sendFile(clientIndexPath);
  });
}

scheduledJobsService.initialize();

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Automation dashboard running at http://localhost:${PORT}`); // eslint-disable-line no-console
  });
}

module.exports = app;
