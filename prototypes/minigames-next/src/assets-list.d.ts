// tools/asset-list.ts: the game's list of pictures, built into the script
declare module "virtual:lb-assets" {
  const list: { bundles: { name: string; assets: { alias: string | string[]; src: string | string[] }[] }[] };
  export default list;
}
declare module "virtual:lb-assets-lazy" {
  const list: { bundles: { name: string; assets: { alias: string | string[]; src: string | string[] }[] }[] };
  export default list;
}
