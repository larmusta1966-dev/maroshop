import { useCallback, useEffect, useRef, useState } from "react";
import { getAuthContext } from "#/lib/auth.functions";
import type { ServerWishlist } from "#/lib/wishlist.functions";
import {
	addToWishlistFn,
	clearWishlistFn,
	getWishlistCountFn,
	getWishlistFn,
	isInWishlistFn,
	moveToCartFn,
	removeFromWishlistByProductFn,
	removeFromWishlistFn,
} from "#/lib/wishlist.functions";

type WishlistItem = ServerWishlist[0];

const WISHLIST_EVENT = "maroshop:wishlist-updated";

export function useWishlist() {
	const [items, setItems] = useState<WishlistItem[]>([]);
	const [ready, setReady] = useState(false);
	const [isAuthenticated, setIsAuthenticated] = useState(false);
	const [count, setCount] = useState(0);
	const initialLoadDoneRef = useRef(false);

	const dispatchUpdate = useCallback(() => {
		window.dispatchEvent(new Event(WISHLIST_EVENT));
	}, []);

	const refreshWishlist = useCallback(async () => {
		if (!isAuthenticated) return;
		try {
			const [serverWishlist, serverCount] = await Promise.all([
				getWishlistFn(),
				getWishlistCountFn(),
			]);
			setItems(serverWishlist);
			setCount(serverCount);
		} catch (error) {
			console.error("Refresh wishlist failed:", error);
		}
	}, [isAuthenticated]);

	useEffect(() => {
		let mounted = true;

		async function loadInitialWishlist() {
			try {
				const authContext = await getAuthContext();
				if (!mounted) return;

				setIsAuthenticated(!!authContext);

				if (authContext) {
					const [serverWishlist, serverCount] = await Promise.all([
						getWishlistFn(),
						getWishlistCountFn(),
					]);
					setItems(serverWishlist);
					setCount(serverCount);
				} else {
					setItems([]);
					setCount(0);
				}
			} catch {
				if (!mounted) return;
				setItems([]);
				setCount(0);
			} finally {
				if (mounted) {
					setReady(true);
					initialLoadDoneRef.current = true;
				}
			}
		}

		loadInitialWishlist();

		const sync = () => {
			if (!isAuthenticated) {
				setItems([]);
				setCount(0);
			}
		};

		window.addEventListener(WISHLIST_EVENT, sync);
		window.addEventListener("storage", sync);
		return () => {
			mounted = false;
			window.removeEventListener(WISHLIST_EVENT, sync);
			window.removeEventListener("storage", sync);
		};
	}, [isAuthenticated]);

	const add = useCallback(
		async (productId: string, variantId?: string | null) => {
			if (!isAuthenticated) return;

			try {
				await addToWishlistFn({ data: { productId, variantId } });
				await refreshWishlist();
				dispatchUpdate();
			} catch (error) {
				console.error("Add to wishlist failed:", error);
			}
		},
		[isAuthenticated, refreshWishlist, dispatchUpdate],
	);

	const remove = useCallback(
		async (itemId: string) => {
			if (!isAuthenticated) return;

			try {
				await removeFromWishlistFn({ data: { itemId } });
				await refreshWishlist();
				dispatchUpdate();
			} catch (error) {
				console.error("Remove from wishlist failed:", error);
			}
		},
		[isAuthenticated, refreshWishlist, dispatchUpdate],
	);

	const removeByProduct = useCallback(
		async (productId: string, variantId?: string | null) => {
			if (!isAuthenticated) return;

			try {
				await removeFromWishlistByProductFn({ data: { productId, variantId } });
				await refreshWishlist();
				dispatchUpdate();
			} catch (error) {
				console.error("Remove from wishlist by product failed:", error);
			}
		},
		[isAuthenticated, refreshWishlist, dispatchUpdate],
	);

	const check = useCallback(
		async (productId: string, variantId?: string | null): Promise<boolean> => {
			if (!isAuthenticated) return false;
			return isInWishlistFn({ data: { productId, variantId } });
		},
		[isAuthenticated],
	);

	const moveItemToCart = useCallback(
		async (itemId: string) => {
			if (!isAuthenticated) return null;

			try {
				const result = await moveToCartFn({ data: { itemId } });
				if (result) {
					await refreshWishlist();
					dispatchUpdate();
				}
				return result;
			} catch (error) {
				console.error("Move to cart failed:", error);
				return null;
			}
		},
		[isAuthenticated, refreshWishlist, dispatchUpdate],
	);

	const clear = useCallback(async () => {
		if (!isAuthenticated) return;

		try {
			await clearWishlistFn();
			await refreshWishlist();
			dispatchUpdate();
		} catch (error) {
			console.error("Clear wishlist failed:", error);
		}
	}, [isAuthenticated, refreshWishlist, dispatchUpdate]);

	const isInWishlist = useCallback(
		(productId: string, variantId?: string | null) => {
			return items.some(
				(i) => i.productId === productId && i.variantId === (variantId ?? null),
			);
		},
		[items],
	);

	return {
		items,
		ready,
		isAuthenticated,
		count,
		add,
		remove,
		removeByProduct,
		check,
		moveItemToCart,
		clear,
		isInWishlist,
	};
}
