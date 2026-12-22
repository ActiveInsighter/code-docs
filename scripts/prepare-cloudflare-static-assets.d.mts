export declare const CLOUDFLARE_DYNAMIC_REDIRECT_LIMIT: number;
export declare function buildCloudflareRedirects(
  rewrites?: Array<{ source: string; destination: string }>,
): string;
export declare function buildCloudflareHeaders(): string;
export declare function buildCloudflareAssetsIgnore(): string;
export declare function canonicalizeAssetNames(outputRoot: string): Promise<{
  renamed: number;
  rewrites: Array<{ source: string; destination: string }>;
}>;
export declare function prepareCloudflareStaticAssets(outputRoot?: string): Promise<void>;
