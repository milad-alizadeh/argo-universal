import { router } from 'expo-router';
import {
  NavigationContext,
  NavigationRouteContext,
} from 'expo-router/react-navigation';
import { use } from 'react';
import { handOffInPlace, type InPlaceParams } from './hand-off-in-place';

// The calling page turns into another by its params, even when focus has moved on. Without a navigator, as in a story, the router takes the params.
export function useHandOffInPlace(): (params: InPlaceParams) => boolean {
  const navigation = use(NavigationContext);
  const route = use(NavigationRouteContext);

  if (!navigation || !route)
    return (params) => {
      router.setParams(params);

      return true;
    };

  return (params) =>
    handOffInPlace(
      {
        key: route.key,
        navigation: {
          getState: () => navigation.getState(),
          setParams: (next) => navigation.setParams(next),
        },
      },
      params,
    );
}
