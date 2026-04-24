import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import App from './App';

describe('App shell', () => {
  test('renders the overview screen and core navigation', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );

    expect(screen.getByText(/Created by/i)).toBeTruthy();
    expect(screen.getByText(/Robotti Tech Services/i)).toBeTruthy();
    expect(screen.getByText('Operational Overview')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: /GitLab/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /Inventory/i }).length).toBeGreaterThan(0);
  });
});
