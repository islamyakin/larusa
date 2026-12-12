use app::http::handlers::welcome::{DESCRIPTION, TITLE};
use laravel::testing::prelude::*;

#[laravel::test]
async fn the_welcome_page_renders(app: Application) {
    app.get("/").await.assert_ok();
}

#[laravel::test]
async fn the_welcome_page_has_one_title_and_social_tags(app: Application) {
    app.get("/")
        .await
        .assert_head()
        .title(TITLE)
        .meta("description", DESCRIPTION)
        .meta("og:site_name", "Larusa")
        .has("og:image")
        .has("twitter:card");
}
