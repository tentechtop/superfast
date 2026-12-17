import React from 'react';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import BackupAndSyncToggle from './BackupAndSyncToggle';

jest.mock('../../../../constants/superfast', () => ({ SUPERFAST_BUILD: true }));

it('shows that cloud backup and profile sync are unavailable', () => {
  const screen = renderWithProvider(<BackupAndSyncToggle />);
  expect(screen.getByText('云备份与资料同步未启用。')).toBeTruthy();
  expect(screen.queryByRole('switch')).toBeNull();
});
