import { useCallback, useState } from "react";
import { getAuthContext } from "#/lib/auth.functions";
import {
	type ClientReview,
	type ClientReviewSummary,
	canUserReviewFn,
	createReviewFn,
	deleteReviewFn,
	getReviewSummaryFn,
	getReviewsByProductFn,
	getUserReviewForProductFn,
} from "#/lib/reviews.functions";

export type Review = ClientReview;
export type ReviewSummary = ClientReviewSummary;

export function useReviews(productId: string) {
	const [reviews, setReviews] = useState<Review[]>([]);
	const [summary, setSummary] = useState<ReviewSummary | null>(null);
	const [userReview, setUserReview] = useState<Review | null>(null);
	const [canReview, setCanReview] = useState<{
		canReview: boolean;
		reason?: string;
	} | null>(null);
	const [loading, setLoading] = useState(false);
	const [loadingMore, setLoadingMore] = useState(false);
	const [hasMore, setHasMore] = useState(true);
	const [offset, setOffset] = useState(0);
	const LIMIT = 10;

	const fetchSummary = useCallback(async () => {
		try {
			const data = await getReviewSummaryFn({ data: { productId } });
			setSummary(data);
		} catch (error) {
			console.error("Fetch review summary failed:", error);
		}
	}, [productId]);

	const fetchReviews = useCallback(
		async (reset = false) => {
			if (loadingMore) return;
			if (reset) {
				setLoading(true);
				setOffset(0);
			} else {
				setLoadingMore(true);
			}

			try {
				const currentOffset = reset ? 0 : offset;
				const data = await getReviewsByProductFn({
					data: {
						productId,
						status: "approved",
						limit: LIMIT,
						offset: currentOffset,
					},
				});
				setReviews((prev) =>
					reset ? data.reviews : [...prev, ...data.reviews],
				);
				setHasMore(data.reviews.length >= LIMIT);
				if (!reset) setOffset((o) => o + LIMIT);
			} catch (error) {
				console.error("Fetch reviews failed:", error);
			} finally {
				setLoading(false);
				setLoadingMore(false);
			}
		},
		[productId, offset, loadingMore],
	);

	const fetchUserReview = useCallback(async () => {
		try {
			const authContext = await getAuthContext();
			if (!authContext) {
				setUserReview(null);
				setCanReview({
					canReview: false,
					reason: "Connectez-vous pour laisser un avis.",
				});
				return;
			}
			const [userReviewData, canReviewData] = await Promise.all([
				getUserReviewForProductFn({
					data: { productId, variantId: null },
				}),
				canUserReviewFn({ data: { productId, variantId: null } }),
			]);
			setUserReview(userReviewData);
			setCanReview(canReviewData);
		} catch (error) {
			console.error("Fetch user review failed:", error);
		}
	}, [productId]);

	const loadMore = useCallback(() => {
		if (!loadingMore && hasMore && !loading) {
			fetchReviews(false);
		}
	}, [loadingMore, hasMore, loading, fetchReviews]);

	const submitReview = useCallback(
		async (input: {
			rating: number;
			title: string;
			body: string;
			variantId?: string | null;
		}) => {
			setLoading(true);
			try {
				const newReview = await createReviewFn({
					data: {
						productId,
						variantId: input.variantId ?? null,
						rating: input.rating,
						title: input.title,
						body: input.body,
					},
				});
				setUserReview(newReview);
				setCanReview({
					canReview: false,
					reason: "Votre avis a été soumis et sera publié après modération.",
				});
				await fetchSummary();
				if (newReview.status === "approved") {
					setReviews((prev) => [newReview, ...prev]);
				}
				return newReview;
			} catch (error) {
				console.error("Submit review failed:", error);
				throw error;
			} finally {
				setLoading(false);
			}
		},
		[productId, fetchSummary],
	);

	const removeReview = useCallback(
		async (reviewId: string) => {
			setLoading(true);
			try {
				await deleteReviewFn({ data: { reviewId } });
				setUserReview(null);
				setCanReview({ canReview: true });
				await fetchSummary();
				fetchReviews(true);
			} catch (error) {
				console.error("Delete review failed:", error);
				throw error;
			} finally {
				setLoading(false);
			}
		},
		[fetchSummary, fetchReviews],
	);

	return {
		reviews,
		summary,
		userReview,
		canReview,
		loading,
		loadingMore,
		hasMore,
		loadMore,
		fetchSummary,
		fetchReviews: () => fetchReviews(true),
		fetchUserReview,
		submitReview,
		removeReview,
	};
}
