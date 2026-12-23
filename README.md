# Christofides Tour Builder

A small Python web server serves the page and computes tours. It uses only the Python standard library.

## Run locally

```sh
python3 tsp_app.py
```

Open http://127.0.0.1:8765/.

## Publish with Render's free plan

1. Push this folder to a GitHub repository. The repository must include `app.js`, `index.html`, `styles.css`, `tsp_app.py`, and `render.yaml`.
2. In the [Render Dashboard](https://dashboard.render.com/), choose **New > Blueprint** and connect that repository.
3. Review the service defined by `render.yaml`, confirm **Free** as its plan, then deploy.
4. Open the `onrender.com` URL shown for the new web service.

The `render.yaml` file supplies the build and start commands. No package installation or environment variables are needed. Render sets `PORT`, and the app listens on that port automatically.

The free service sleeps after 15 minutes without traffic; the first visit after that can take about a minute to load. The app stores no user data, so restarts do not erase work saved on the server.
