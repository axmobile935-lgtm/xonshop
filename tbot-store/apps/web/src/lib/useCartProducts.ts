import { useQueries } from '@tanstack/react-query';
import type { CartItem } from '@tbot/shared';
import { api } from './api';

export function useCartProducts(cart: CartItem[]) {
  const productIds = [...new Set(cart.map((item) => item.productId))];
  const queries = useQueries({
    queries: productIds.map((id) => ({
      queryKey: ['product', id],
      queryFn: () => api.getProduct(id),
      staleTime: 15_000,
    })),
  });
  const products = new Map(queries.flatMap(({ data }) => data ? [[data.item.id, data.item] as const] : []));
  const enrichedCart = cart.flatMap((item) => {
    const product = products.get(item.productId);
    const variant = product?.variants.find((candidate) => candidate.id === item.variantId);
    return product && variant ? [{ ...item, product, variant }] : [];
  });

  return { enrichedCart, loadingCart: queries.some((query) => query.isPending) };
}
