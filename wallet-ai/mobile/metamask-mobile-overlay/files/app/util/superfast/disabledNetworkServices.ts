import {
  GeolocationApiService,
  UNKNOWN_LOCATION,
} from '@metamask/geolocation-controller';

/** The wallet has no configured geolocation service. */
export class DisabledGeolocationApiService extends GeolocationApiService {
  override fetchGeolocation(): ReturnType<
    GeolocationApiService['fetchGeolocation']
  > {
    return Promise.resolve(UNKNOWN_LOCATION);
  }

  override fetchGeolocationData(): ReturnType<
    GeolocationApiService['fetchGeolocationData']
  > {
    return Promise.reject(new Error('Geolocation is disabled in this build.'));
  }
}
