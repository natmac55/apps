# Stride

A walk tracker for time, distance, and average speed. Working title.

The browser asks for location while a walk is running. Points worse than 50 metres of accuracy are ignored, as are jumps faster than about 43 km/h. Pausing stops the clock. If you refresh mid-walk, it comes back paused so the gap is not counted as walking.

There is no points system and no payment model. You can type a weekly distance for yourself; that is only a target, not a game.

```bash
npm install
npm run dev
```

Open http://localhost:5176. `npm start` builds and serves on port 8793. Location works on localhost.

Download backup saves walks as JSON, including the route. Restore replaces the walks stored in this browser.
