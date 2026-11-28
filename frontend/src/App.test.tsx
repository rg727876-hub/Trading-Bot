import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { App } from './App';
import type { DashboardApi } from './services/api';

const api: DashboardApi = {
  getDashboard: async () => ({
    balance: { balance: '1000', equity: '1012.5' },
    market: [],
    performance: {
      maxDrawdown: '4',
      maxDrawdownPercent: '0.4',
      netPnl: '0',
      totalTrades: 0,
      winRate: '0',
    },
    positions: [],
    status: {
      mode: 'paper',
      signal: { action: 'BUY', timestamp: '2026-01-01T00:00:00.000Z' },
      status: 'STOPPED',
      symbol: 'ETHUSDT',
      timeframe: '15m',
    },
    trades: [],
  }),
  setBotState: async () => ({
    mode: 'paper',
    signal: null,
    status: 'RUNNING',
    symbol: 'ETHUSDT',
    timeframe: '15m',
  }),
};

afterEach(() => cleanup());

describe('App', () => {
  it('renders paper-trading dashboard data from the API', async () => {
    render(<App api={api} />);

    expect(await screen.findByText('Paper Trading Dashboard')).toBeInTheDocument();
    expect(screen.getByText('STOPPED')).toBeInTheDocument();
    expect(screen.getByText('$1000')).toBeInTheDocument();
    expect(screen.getByText('$1012.5')).toBeInTheDocument();
    expect(screen.getByText('$4 (0.40%)')).toBeInTheDocument();
    expect(screen.getByText('BUY')).toBeInTheDocument();
    expect(screen.getByText('ETHUSDT — 15m candles')).toBeInTheDocument();
    expect(screen.getByText('No open positions')).toBeInTheDocument();
    expect(screen.getByText('No closed trades')).toBeInTheDocument();
  });

  it('requires confirmation before stopping the paper bot', async () => {
    const setBotState = vi.fn(api.setBotState);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<App api={{ ...api, setBotState }} />);

    await screen.findByText('Paper Trading Dashboard');
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));

    expect(confirm).toHaveBeenCalledWith('Stop the paper-trading bot?');
    expect(setBotState).not.toHaveBeenCalled();
  });
});
