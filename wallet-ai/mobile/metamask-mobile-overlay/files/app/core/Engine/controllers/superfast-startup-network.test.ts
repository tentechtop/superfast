import { geolocationApiServiceInit } from './geolocation-api-service-init';
import { geolocationControllerInit } from './geolocation-controller';
import { rampsControllerInit } from './ramps-controller/ramps-controller-init';
import { DisabledGeolocationApiService } from '../../../util/superfast/disabledNetworkServices';
import { GeolocationController } from '@metamask/geolocation-controller';
import { RampsController } from '@metamask/ramps-controller';

jest.mock('../../../constants/superfast', () => ({ SUPERFAST_BUILD: true }));
jest.mock('../../../util/superfast/disabledNetworkServices', () => ({
  DisabledGeolocationApiService: jest.fn(),
}));
jest.mock('@metamask/geolocation-controller', () => ({
  ...jest.requireActual('@metamask/geolocation-controller'),
  GeolocationController: jest
    .fn()
    .mockImplementation(() => ({ getGeolocation: jest.fn() })),
}));
jest.mock('@metamask/ramps-controller', () => ({
  ...jest.requireActual('@metamask/ramps-controller'),
  RampsController: jest
    .fn()
    .mockImplementation(() => ({
      init: jest.fn(),
      startOrderPolling: jest.fn(),
    })),
}));

it('uses the disabled geolocation service and skips startup geolocation', () => {
  geolocationApiServiceInit({ controllerMessenger: {} } as never);
  expect(DisabledGeolocationApiService).toHaveBeenCalled();
  const { controller } = geolocationControllerInit({
    controllerMessenger: {},
    persistedState: { GeolocationController: { location: 'US' } },
  } as never);
  expect(controller.getGeolocation).not.toHaveBeenCalled();
  expect(GeolocationController).toHaveBeenCalledWith(
    expect.objectContaining({
      state: expect.objectContaining({ location: 'UNKNOWN' }),
    }),
  );
});

it('does not initialize or poll the trading service at startup', () => {
  const { controller } = rampsControllerInit({
    controllerMessenger: {},
    initMessenger: { subscribe: jest.fn() },
    persistedState: {},
  } as never);
  expect(RampsController).toHaveBeenCalled();
  expect(controller.init).not.toHaveBeenCalled();
  expect(controller.startOrderPolling).not.toHaveBeenCalled();
});
