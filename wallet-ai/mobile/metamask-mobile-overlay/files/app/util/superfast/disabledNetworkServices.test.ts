import { UNKNOWN_LOCATION } from '@metamask/geolocation-controller';
import { DisabledGeolocationApiService } from './disabledNetworkServices';

it('registers a geolocation service that never calls the configured fetch', async () => {
  const handlers = new Map<string, (...args: unknown[]) => unknown>();
  const messenger = {
    registerMethodActionHandlers: (
      client: { name: string },
      names: string[],
    ) => {
      for (const name of names) {
        const method = (client as unknown as Record<string, unknown>)[name];
        if (typeof method === 'function')
          handlers.set(`${client.name}:${name}`, method.bind(client));
      }
    },
  };
  const fetchMock = jest.fn();
  const service = new DisabledGeolocationApiService({
    messenger: messenger as never,
    fetch: fetchMock,
  });
  await expect(service.fetchGeolocation()).resolves.toBe(UNKNOWN_LOCATION);
  await expect(service.fetchGeolocationData()).rejects.toThrow('disabled');
  await expect(
    handlers.get('GeolocationApiService:fetchGeolocationData')?.(),
  ).rejects.toThrow('disabled');
  expect(fetchMock).not.toHaveBeenCalled();
});
