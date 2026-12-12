use laravel::head::{self, Head, OgImage, OgType, TwitterCard};
use laravel::inertia::{self, Page, props};

pub const TITLE: &str = "Larusa: aplikasi belajar Kubernetes interaktif untuk developer";
pub const DESCRIPTION: &str = "Klik komponen Kubernetes, dari Pod sampai kube-apiserver, untuk melihat fungsi, koneksi, contoh YAML, dan perintah kubectl-nya.";

pub async fn show() -> Page {
    head::merge(
        Head::new()
            .exact_title(TITLE)
            .description(DESCRIPTION)
            .og_type(OgType::Website)
            .og_site_name("Larusa")
            .og_image(OgImage::new("/share.webp").alt("Penjelajah komponen Kubernetes"))
            .twitter_card(TwitterCard::SummaryLargeImage),
    );

    inertia::render("Welcome", props! { laravelVersion => laravel::VERSION })
}
