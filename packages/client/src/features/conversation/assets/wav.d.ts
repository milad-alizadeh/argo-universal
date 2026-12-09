// Metro imports a sound as an asset's id and Vite as its address; expo-asset resolves either.
declare module '*.wav' {
  const asset: number | string;

  export default asset;
}
