const axios = require("axios");
const cheerio = require("cheerio");
const xml2js = require("xml2js");
const { Feed } = require("feed");

module.exports = async (req, res) => {

  try {

    // DESCARGAR RSS ORIGINAL
    const rssResponse = await axios.get(
      "https://lavozdetomelloso.com/rss",
      {
        headers: {
          "User-Agent": "Mozilla/5.0"
        },
        timeout: 15000
      }
    );

    // PARSEAR RSS XML
    const rssData =
      await xml2js.parseStringPromise(
        rssResponse.data
      );

    const channel =
      rssData.rss.channel[0];

    const items =
      channel.item || [];

    // CREAR FEED ATOM
    const feed = new Feed({

      title:
        channel.title[0],

      description:
        channel.description[0],

      id:
        channel.link[0],

      link:
        channel.link[0],

      language: "es",

      favicon:
        "https://lavozdetomelloso.com/favicon.ico",

      updated:
        new Date(),

      generator:
        "La Voz Atom Generator",

      feedLinks: {
        atom:
          "https://lavoz-feed.vercel.app/atom.xml"
      },

      author: {
        name:
          "La Voz de Tomelloso",
        link:
          "https://lavozdetomelloso.com"
      }

    });

    const selectedItems =
      items.slice(0, 10).reverse();

    const feedItems =
      await Promise.all(

        selectedItems.map(async (item) => {

          const link =
            item.link[0];

          try {

            const response =
              await axios.get(link, {

                headers: {
                  "User-Agent":
                    "Mozilla/5.0"
                },

                timeout: 10000

              });

            const $ =
              cheerio.load(response.data);

            // TITULAR REAL
            const title =
              $("#titularN")
                .first()
                .text()
                .replace(/\s+/g, " ")
                .trim();

            // SUBTÍTULO
            const subtitle =
              $("h2.subtitulo")
                .first()
                .text()
                .replace(/\s+/g, " ")
                .trim();

            // AUTOR
            const author =
              $("span.autor")
                .first()
                .text()
                .replace(/\s+/g, " ")
                .trim();

            // IMAGEN PRINCIPAL
            let image =
              $('meta[property="og:image"]')
                .attr("content") || "";

            // FALLBACK IMAGEN
            if (!image) {

              image =
                $("img.img-fluid")
                  .first()
                  .attr("src") || "";

            }

            // CATEGORÍA
            let category = "";

            const categoryElement =
              $('div.d-flex.justify-content-center a[href*="/Categoria/"]')
                .first();

            if (categoryElement.length) {

              category =
                categoryElement
                  .text()
                  .replace(/\s+/g, " ")
                  .trim();

            }

            // =====================================================
            // CONTENIDO
            // =====================================================

            let articleContent = "";

            // -----------------------------------------------------
            // EFEMÉRIDES
            // -----------------------------------------------------
            // Para las efemérides utilizamos directamente
            // el contenido completo que llega en el RSS original.
            // Así no se pierde ninguna efeméride al volver a
            // extraer los párrafos de la página web.
            // -----------------------------------------------------

            const esEfemerides =
              title
                .toLowerCase()
                .startsWith("efemérides");

            if (esEfemerides) {

              const rawDescription =
                item.description
                  ? item.description[0]
                  : "";

              const $description =
                cheerio.load(
                  `<div>${rawDescription}</div>`,
                  {
                    decodeEntities: true
                  }
                );

              articleContent =
                $description("div")
                  .text()
                  .replace(/\s+/g, " ")
                  .trim();

            } else {

              // ---------------------------------------------------
              // RESTO DE NOTICIAS
              // ---------------------------------------------------

$("p").each((i, el) => {

  const text =
    $(el)
      .text()
      .replace(/\s+/g, " ")
      .trim();

  if (

    text.length > 0 &&

    !text.includes("Publicidad") &&

    !text.includes("Relacionados") &&

    !text.includes("WhatsApp") &&

    !text.includes("Facebook") &&

    !text.includes("Twitter") &&

    !text.includes("Telegram") &&
 !text.includes("Debe Iniciar Sesión") &&
  !text.includes("Haga click para iniciar sesión") &&
  !text.includes("Iniciar sesión") &&
  !text.includes("para comentar")
  ) {

    articleContent +=
      `<p>${text}</p>`;

  }

});

                        }

            // Si no se ha podido extraer el contenido de la página,
            // usar como respaldo la descripción original del RSS.
            if (
              !articleContent.trim() &&
              item.description &&
              item.description[0]
            ) {
              const rawDescription = item.description[0];

              const $description = cheerio.load(
                `<div>${rawDescription}</div>`,
                {
                  decodeEntities: true
                }
              );

              articleContent = $description("div")
                .text()
                .replace(/\s+/g, " ")
                .trim();
            }

            // =====================================================
            // RESUMEN
            // =====================================================
            const rawSummary =
              subtitle ||
              (
                item.description
                  ? item.description[0]
                  : ""
              );

            const summary =
              `${category || "Noticias"}|||${rawSummary}`;

            // =====================================================
            // CONTENIDO FINAL
            // =====================================================

            const content = `
              ${
                image
                  ? `<p><img src="${image}" alt="${title}" /></p>`
                  : ""
              }
              ${
                subtitle
                  ? `<p><strong>${subtitle}</strong></p>`
                  : ""
              }
              ${articleContent}
            `;

            // FECHA
            const pubDate =
              item.pubDate
                ? new Date(item.pubDate[0])
                : new Date();

            // DEVOLVER EL ITEM
            return {

              title,

              id: link,

              link,

              description: summary,

              content,

              author: [
                {
                  name:
                    author || "La Voz"
                }
              ],

              category:
                category
                  ? [{ name: category }]
                  : [],

              date: pubDate

            };

          } catch (err) {

            console.log(
              "Error noticia:",
              link,
              err.message
            );

            return null;

          }

        })

      );

    // AÑADIR SOLO LOS ITEMS VÁLIDOS
    feedItems
      .filter(Boolean)
      .forEach(item =>
        feed.addItem(item)
      );

    // GENERAR XML ATOM
    let atomXml =
      feed.atom1();

    // CONVERTIR CATEGORÍAS PARA MAKE
    atomXml = atomXml.replace(

      /<category[^>]*label="([^"]+)"[^>]*\/>/g,

      "<category>$1</category><category_text>$1</category_text>"

    );

    // CABECERAS
    res.setHeader(
      "Content-Type",
      "application/atom+xml; charset=utf-8"
    );

    // Cache corta para aliviar Vercel
    res.setHeader(
      "Cache-Control",
      "s-maxage=60, stale-while-revalidate=300"
    );

    return res
      .status(200)
      .send(atomXml);

  } catch (error) {

    console.error(error);

    return res
      .status(500)
      .send(error.message);

  }

};
