// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import WToggleSwitch from '.';

it('focuses the switch with Tab and activates it once with Space', async () => {
  const user = userEvent.setup();
  const handlerClick = vi.fn();
  render(<WToggleSwitch label="uploadFile" active={false} handlerClick={handlerClick} />);

  await user.tab();
  expect(document.activeElement).toBe(
    screen.getByRole('switch', { name: 'uploadFile', checked: false }),
  );
  await user.keyboard(' ');
  expect(handlerClick).toHaveBeenCalledTimes(1);
});
