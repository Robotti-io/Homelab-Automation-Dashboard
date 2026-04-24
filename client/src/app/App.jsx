import { Route, Routes } from 'react-router-dom';
import AppLayout from './layout/AppLayout';
import PageIntro from '../components/PageIntro';
import HomePage from '../features/home/HomePage';
import GitLabPage from '../features/gitlab/GitLabPage';
import GitHubPage from '../features/github/GitHubPage';
import AzurePage from '../features/azure/AzurePage';
import M365Page from '../features/m365/M365Page';
import NamecheapPage from '../features/namecheap/NamecheapPage';
import WavePage from '../features/wave/WavePage';
import RabbitMQPage from '../features/rabbitmq/RabbitMQPage';
import InventoryPage from '../features/inventory/InventoryPage';
import ScheduledJobsPage from '../features/scheduled-jobs/ScheduledJobsPage';

function NotFoundPage() {
  return (
    <PageIntro
      description="The requested service route does not exist. Use the navigation menu to return to a supported page."
      eyebrow="Route Status"
      stats={[{ label: 'Result', value: 'Not Found', detail: 'The requested route is not part of this dashboard.' }]}
      title="Route not found"
    />
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="gitlab" element={<GitLabPage />} />
        <Route path="github" element={<GitHubPage />} />
        <Route path="azure" element={<AzurePage />} />
        <Route path="m365" element={<M365Page />} />
        <Route path="namecheap" element={<NamecheapPage />} />
        <Route path="wave" element={<WavePage />} />
        <Route path="rabbitmq" element={<RabbitMQPage />} />
        <Route path="inventory" element={<InventoryPage />} />
        <Route path="scheduled-jobs" element={<ScheduledJobsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
