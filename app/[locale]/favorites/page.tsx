// =============================================================
// app/[locale]/favorites/page.tsx
// =============================================================
// Saved professionals — auth-gated Server Component.
//
// AUTH FLOW
//   No session  → redirect to /login?next=/favorites
//   Professional → redirect to /dashboard (pros don't have favorites)
//
// DATA
//   Fetches favorites joined to professionals for the current customer.
//   Each card shows avatar, name, category emoji, city, star rating.
//
// REMOVAL
//   Server Action `removeFavorite` deletes by favorites.id.
//   revalidatePath refreshes the list without a full navigation.
// =============================================================

import type { ReactNode } from "react";
import type { Metadata }                     from "next";
import { redirect }                          from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { revalidatePath }                    from "next/cache";
import { createClient }                      from "@/lib/supabase/server";
import { findCategory } from "@/lib/categories";
import { getCategories } from "@/lib/categories-server";
import Button from "@/components/ui/Button";
import PageHead from "@/components/ui/PageHead";
import NamePlate, { type Plate } from "@/components/services/NamePlate";

// ── Metadata ─────────────────────────────────────────────────
export async function generateMetadata({ params }: { params: PageParams }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "favorites" });
  return { title: t("title") };
}

type PageParams = Promise<{ locale: string }>;

// ── Server Action: remove a favorite ─────────────────────────
async function removeFavorite(formData: FormData) {
  "use server";
  const favoriteId = formData.get("favoriteId") as string;
  if (!favoriteId) return;
  const supabase = await createClient();
  await supabase.from("favorites").delete().eq("id", favoriteId);
  // Revalidate for both locales
  revalidatePath("/el/favorites");
  revalidatePath("/en/favorites");
  revalidatePath("/favorites");
}

// ── DB row type ───────────────────────────────────────────────
/** What a row of the list needs to know about somebody */
type SavedPro = Pick<Plate, "id" | "slug" | "first_name" | "last_name" | "avatar_url" | "city" | "rating" | "review_count" | "price_text" | "category_ids" | "created_at"> & { category_id: string };

interface FavoriteRow { id: string; created_at: string; professionals: SavedPro }

// Recently-viewed row shape returned by Supabase join
interface RecentlyViewedRow { id: string; viewed_at: string; professionals: SavedPro }

// ── Page ─────────────────────────────────────────────────────
export default async function FavoritesPage({
  params,
}: {
  params: PageParams;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const categories = await getCategories();

  const t        = await getTranslations("favorites");
  const supabase = await createClient();

  // ── Auth check ────────────────────────────────────────────
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/${locale}/login?next=/${locale}/favorites`);

  // ── Redirect professionals to their dashboard ─────────────
  const { data: proRow } = await supabase
    .from("professionals")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (proRow) redirect(`/${locale}/dashboard`);

  // ── Fetch customer row ────────────────────────────────────
  const { data: customer } = await supabase
    .from("customers")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();

  // Brand-new user with no customer row → empty state
  const favorites:      FavoriteRow[]       = [];
  const recentlyViewed: RecentlyViewedRow[] = [];

  if (customer) {
    const [favData, recentData] = await Promise.all([
      // Saved favorites
      supabase
        .from("favorites")
        .select(
          "id, created_at, " +
          "professionals!favorites_professional_id_fkey(" +
            "id, slug, first_name, last_name, avatar_url, " +
            "category_id, city, rating, review_count, price_text, category_ids, created_at" +
          ")",
        )
        .eq("customer_id", customer.id)
        .order("created_at", { ascending: false }),

      // Recently viewed — max 12, most recent first
      supabase
        .from("recently_viewed")
        .select(
          "id, viewed_at, " +
          "professionals!recently_viewed_professional_id_fkey(" +
            "id, slug, first_name, last_name, avatar_url, " +
            "category_id, city, rating, review_count, price_text, category_ids, created_at" +
          ")",
        )
        .eq("customer_id", customer.id)
        .order("viewed_at", { ascending: false })
        .limit(12),
    ]);

    // A profile that is no longer public comes back as null: leave it out
    if (favData.data)    favorites.push(...(favData.data       as unknown as FavoriteRow[]).filter((f) => f.professionals));
    if (recentData.data) recentlyViewed.push(...(recentData.data as unknown as RecentlyViewedRow[]).filter((r) => r.professionals));
  }

  // PRD §34: only show "Recently Viewed" section after threshold of 3 profiles
  const showRecent = recentlyViewed.length >= 3;

  const row = (pro: SavedPro, foot?: ReactNode) => {
    const cat = findCategory(categories, pro.category_id);
    return <NamePlate key={pro.id} pro={{ ...pro, distanceKm: null, openToday: false }} trade={locale === "en" ? cat?.nameEn : cat?.nameEl} foot={foot} />;
  };

  // ── Render ────────────────────────────────────────────────
  return (
    <div className="page page-wide">
      <PageHead title={t("title")} picture="heart">{favorites.length === 0 && t("emptyHint")}</PageHead>

      {favorites.length === 0 ? (
        <Button size="lg" href="/services">{t("browseBtn")}</Button>
      ) : (
        <div className="sheet plates">
          {favorites.map((fav) => row(fav.professionals, (
            <form action={removeFavorite}>
              <input type="hidden" name="favoriteId" value={fav.id} />
              <button type="submit" className="quiet-link" aria-label={`${t("remove")}: ${fav.professionals.first_name} ${fav.professionals.last_name}`}>{t("removeShort")}</button>
            </form>
          )))}
        </div>
      )}

      {/* PRD §34: only once somebody has seen three profiles */}
      {showRecent && (
        <section style={{ marginTop: "2.5rem" }}>
          <h2 className="title-section" style={{ marginBottom: "1rem" }}>{t("recentTitle")}</h2>
          <div className="sheet plates">{recentlyViewed.map((seen) => row(seen.professionals))}</div>
        </section>
      )}
    </div>
  );
}
