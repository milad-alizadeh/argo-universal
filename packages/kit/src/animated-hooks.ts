/*
 * `@repo/kit/animated-hooks` resolves through package.json `exports`, where Metro picks no platform file, so this
 * entry imports the platform pair relatively and Metro chooses between them.
 */
export {
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
} from './animated-hooks-platform';
