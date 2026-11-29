import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Check, MessageSquare, ShieldCheck, Star, X } from "lucide-react";
import { useState } from "react";

import { Button } from "#/components/ui/button";
import {
	getPendingReviewsFn,
	updateReviewStatusFn,
} from "#/lib/reviews.functions";

export const Route = createFileRoute("/admin/reviews")({
	loader: () => getPendingReviewsFn({ data: { limit: 50, offset: 0 } }),
	component: AdminReviewsPage,
});

const dateFormatter = new Intl.DateTimeFormat("fr-FR", {
	dateStyle: "medium",
	timeStyle: "short",
});

function AdminReviewsPage() {
	const { reviews, total } = Route.useLoaderData();
	const router = useRouter();
	const [busyId, setBusyId] = useState<string | null>(null);
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");

	async function handleModeration(
		reviewId: string,
		status: "approved" | "rejected",
	) {
		setBusyId(reviewId);
		setNotice("");
		setError("");
		try {
			await updateReviewStatusFn({ data: { reviewId, status } });
			setNotice(
				status === "approved" ? "Avis approuvé et publié." : "Avis rejeté.",
			);
			await router.invalidate();
		} catch (err) {
			setError(
				err instanceof Error
					? err.message
					: "Impossible de mettre à jour le statut de l’avis.",
			);
		} finally {
			setBusyId(null);
		}
	}

	return (
		<main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<p className="text-sm font-medium text-primary">Modération</p>
					<h1 className="mt-1 text-3xl font-bold tracking-tight">
						Avis clients en attente
					</h1>
					<p className="mt-2 text-muted-foreground">
						Approuvez ou rejetez les avis soumis par les clients avant leur
						publication sur les fiches produits.
					</p>
				</div>
				<div className="rounded-lg border bg-card px-4 py-2 text-sm">
					<span className="text-muted-foreground">En attente : </span>
					<span className="font-semibold tabular-nums">{total}</span>
				</div>
			</div>

			{notice ? (
				<div
					className="mt-6 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-950 dark:text-emerald-100"
					role="status"
				>
					{notice}
				</div>
			) : null}

			{error ? (
				<div
					className="mt-6 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
					role="alert"
				>
					{error}
				</div>
			) : null}

			{reviews.length === 0 ? (
				<section className="mt-8 rounded-xl border bg-card p-12 text-center shadow-xs">
					<MessageSquare className="mx-auto h-10 w-10 text-muted-foreground/50" />
					<h2 className="mt-4 text-lg font-semibold">
						Aucun avis en attente de modération
					</h2>
					<p className="mt-1 text-sm text-muted-foreground">
						Tous les avis clients ont été traités.
					</p>
				</section>
			) : (
				<section className="mt-8 space-y-4">
					{reviews.map((review) => {
						const isBusy = busyId === review.id;
						return (
							<article
								className="rounded-xl border bg-card p-6 shadow-xs"
								key={review.id}
							>
								<div className="flex flex-wrap items-start justify-between gap-4">
									<div className="space-y-2">
										<div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
											<span className="font-semibold text-foreground">
												{review.productName ?? review.productId}
											</span>
											{review.variant ? (
												<span>
													· {review.variant.packLabel} ({review.variant.sku})
												</span>
											) : null}
											{review.orderId ? (
												<span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
													<ShieldCheck className="h-3.5 w-3.5" />
													Achat vérifié
												</span>
											) : null}
										</div>

										<div className="flex items-center gap-2">
											<div className="flex items-center gap-0.5">
												{[1, 2, 3, 4, 5].map((star) => (
													<Star
														aria-hidden="true"
														className={`h-4 w-4 ${
															star <= review.rating
																? "fill-yellow-400 text-yellow-400"
																: "text-muted-foreground/30"
														}`}
														key={star}
													/>
												))}
											</div>
											<h2 className="text-base font-semibold text-foreground">
												{review.title}
											</h2>
										</div>

										<p className="text-sm leading-relaxed text-muted-foreground">
											{review.body}
										</p>

										<p className="text-xs text-muted-foreground">
											Par{" "}
											<span className="font-medium text-foreground">
												{review.user.name}
											</span>{" "}
											· {dateFormatter.format(new Date(review.createdAt))}
										</p>
									</div>

									<div className="flex items-center gap-2">
										<Button
											disabled={isBusy}
											onClick={() => handleModeration(review.id, "approved")}
											size="sm"
											type="button"
											variant="default"
										>
											<Check className="h-4 w-4" />
											Approuver
										</Button>
										<Button
											disabled={isBusy}
											onClick={() => handleModeration(review.id, "rejected")}
											size="sm"
											type="button"
											variant="outline"
										>
											<X className="h-4 w-4" />
											Rejeter
										</Button>
									</div>
								</div>
							</article>
						);
					})}
				</section>
			)}
		</main>
	);
}
