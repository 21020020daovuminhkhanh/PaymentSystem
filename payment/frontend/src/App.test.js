import { render, screen } from '@testing-library/react';
import App from './App';

test('renders login route by default', () => {
  render(<App />);
  const linkElement = screen.getByRole('heading', { name: /login/i });
  expect(linkElement).toBeInTheDocument();
});
