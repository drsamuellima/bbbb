import type { CoupleDeckTheme } from '../shared/coupleGames.ts';

export interface WouldYouRatherPrompt {
  prompt: string;
  optionA: string;
  optionB: string;
  theme: Exclude<CoupleDeckTheme, 'mixed'>;
}

export interface KnowMePrompt {
  prompt: string;
  options: [string, string, string, string];
  theme: Exclude<CoupleDeckTheme, 'mixed'>;
}

export interface ThisOrThatPrompt {
  prompt: string;
  optionA: string;
  optionB: string;
  theme: Exclude<CoupleDeckTheme, 'mixed'>;
}

export interface WavelengthPrompt {
  leftLabel: string;
  rightLabel: string;
}

export interface FinishSentencePrompt {
  prompt: string;
  theme: Exclude<CoupleDeckTheme, 'mixed'>;
}

export interface TaggedPhrasePrompt {
  phrase: string;
  category: string;
  theme: Exclude<CoupleDeckTheme, 'mixed'>;
}

export const WOULD_YOU_RATHER_PROMPTS: WouldYouRatherPrompt[] = [
  {
    prompt: 'Pick our dream getaway upgrade:',
    optionA: 'Private cabin overlooking snowy mountains',
    optionB: 'Overwater bungalow on a tropical lagoon',
    theme: 'travel',
  },
  {
    prompt: 'For the rest of the year, every weekend date is:',
    optionA: 'A cozy homemade dinner + movie marathon',
    optionB: 'Trying a brand-new surprise city or restaurant',
    theme: 'playful',
  },
  {
    prompt: 'If we could instantly master one skill together:',
    optionA: 'Speak a new language fluently',
    optionB: 'Cook restaurant-level meals from scratch',
    theme: 'deep',
  },
  {
    prompt: 'Pick a shared superpower for us:',
    optionA: 'Teleport anywhere for 24 hours each month',
    optionB: 'Pause time together for one extra hour every morning',
    theme: 'playful',
  },
  {
    prompt: 'If we won a free week off work tomorrow:',
    optionA: 'Road trip with no fixed itinerary',
    optionB: 'All-inclusive luxury resort with zero planning',
    theme: 'travel',
  },
  {
    prompt: 'Choose our Friday night soundtrack:',
    optionA: 'Live concert in a packed venue',
    optionB: 'Vinyl records and candlelight at home',
    theme: 'playful',
  },
  {
    prompt: 'Pick our pet policy:',
    optionA: 'Adopt two playful dogs right away',
    optionB: 'Adopt two chill cats right away',
    theme: 'playful',
  },
  {
    prompt: 'If we opened a small business together:',
    optionA: 'A neighborhood coffee shop & bakery',
    optionB: 'A boutique bookstore with evening wine',
    theme: 'deep',
  },
  {
    prompt: 'On a long flight across the world:',
    optionA: 'Binge movies and snacks nonstop',
    optionB: 'Sleep immediately so we land fresh',
    theme: 'travel',
  },
  {
    prompt: 'Choose how we celebrate anniversaries:',
    optionA: 'Recreate our very first date every year',
    optionB: 'Pick a completely new bucket-list activity',
    theme: 'deep',
  },
  {
    prompt: 'Pick a Sunday morning ritual:',
    optionA: 'Sleep in until noon with breakfast in bed',
    optionB: 'Wake up early for a sunrise walk and coffee',
    theme: 'playful',
  },
  {
    prompt: 'If we moved abroad for one year:',
    optionA: 'Coastal Mediterranean town',
    optionB: 'Fast-paced East Asian metropolis',
    theme: 'travel',
  },
  {
    prompt: 'Pick our dessert rule:',
    optionA: 'Always split one dessert to taste together',
    optionB: 'Order two different desserts and trade bites',
    theme: 'playful',
  },
  {
    prompt: 'At a theme park together:',
    optionA: 'Head straight for the tallest roller coaster',
    optionB: 'Stick to games, street food, and scenic rides',
    theme: 'playful',
  },
  {
    prompt: 'If we got snowed in for three days:',
    optionA: 'Board games, puzzles, and competitive trivia',
    optionB: 'Build a pillow fort and watch a trilogy',
    theme: 'playful',
  },
  {
    prompt: 'When taking vacation photos:',
    optionA: 'Take hundreds of candid & posed shots',
    optionB: 'Keep phones pocketed and snap 3 favorites a day',
    theme: 'travel',
  },
  {
    prompt: 'Choose our home kitchen priority:',
    optionA: 'Pro-grade espresso & latte station',
    optionB: 'Outdoor pizza oven & grill setup',
    theme: 'deep',
  },
  {
    prompt: 'Pick a double-date preference:',
    optionA: 'Keep date nights strictly just the two of us',
    optionB: 'Host lively game nights with close friends',
    theme: 'deep',
  },
  {
    prompt: 'In our dream future home, what matters more?',
    optionA: 'Massive sunlit kitchen & dining room',
    optionB: 'Wrap-around porch with ocean or forest view',
    theme: 'deep',
  },
  {
    prompt: 'Pick our train journey:',
    optionA: 'Scenic Swiss Alps sleeper train',
    optionB: 'Japanese Shinkansen city-hopping pass',
    theme: 'travel',
  },
];

export const KNOW_ME_PROMPTS: KnowMePrompt[] = [
  {
    prompt: 'Which late-night craving wins 9 times out of 10?',
    options: ['Salty fries or chips', 'Ice cream or chocolate', 'Spicy noodles / takeout', 'Toast, cereal, or fruit'],
    theme: 'playful',
  },
  {
    prompt: 'What is my ideal stress-relief evening after a hard week?',
    options: ['Long hot shower & quiet bed', 'Venting over dinner together', 'Workout or brisk walk', 'Binge-watching a comfort show'],
    theme: 'deep',
  },
  {
    prompt: 'How early do I genuinely prefer arriving at the airport?',
    options: ['3+ hours early — zero stress', 'About 2 hours — right on schedule', '90 minutes — brisk and smooth', 'Cutting it close to boarding'],
    theme: 'travel',
  },
  {
    prompt: 'Which gift style means the absolute most to me?',
    options: ['Handwritten letter or keepsake', 'Surprise experience / trip', 'Something super practical I mentioned', 'Spontaneous flowers or favorite treat'],
    theme: 'deep',
  },
  {
    prompt: 'When we pick a movie together, which genre do I lean toward first?',
    options: ['Mystery / Thriller', 'Comedy / Feel-good', 'Sci-Fi / Fantasy', 'Romance / Drama'],
    theme: 'playful',
  },
  {
    prompt: 'What is my signature coffee or morning drink order?',
    options: ['Iced latte / cold brew', 'Hot cappuccino / flat white', 'Matcha or herbal tea', 'Black coffee or straight espresso'],
    theme: 'playful',
  },
  {
    prompt: 'On vacation, how packed do I want the daily schedule?',
    options: ['Color-coded itinerary from 8 AM', 'Two anchor plans + room to wander', 'Total wing-it mode', 'Poolside / beach lounging all day'],
    theme: 'travel',
  },
  {
    prompt: 'Which household chore do I secretly dislike the most?',
    options: ['Folding & putting away laundry', 'Scrubbing dishes & sink', 'Vacuuming & mopping floors', 'Taking out trash & recycling'],
    theme: 'playful',
  },
  {
    prompt: 'What kind of weather puts me in the best mood?',
    options: ['Crisp sunny autumn afternoon', 'Warm golden summer evening', 'Cozy thunderstorm indoors', 'Fresh snowy winter morning'],
    theme: 'deep',
  },
  {
    prompt: 'If I could eat one cuisine exclusively for a month:',
    options: ['Italian (pasta & wood-fired pizza)', 'Japanese (sushi & ramen)', 'Mexican (tacos & bowls)', 'Mediterranean / Greek'],
    theme: 'travel',
  },
  {
    prompt: 'How do I usually react when someone spoils a show ending?',
    options: ['Playfully furious for days', 'Pretend not to care while dying inside', 'Actually appreciate knowing what happens', 'Forget the spoiler immediately'],
    theme: 'playful',
  },
  {
    prompt: 'At a restaurant, how do I decide what to order?',
    options: ['Study the menu online before arriving', 'Ask the server for their top pick', 'Order the exact comfort dish every time', 'Decide last second when ordering'],
    theme: 'playful',
  },
  {
    prompt: 'Which small gesture from a partner melts me fastest?',
    options: ['Making my morning drink without asking', 'Sending a thoughtful midday voice note', 'Unprompted back or shoulder rub', 'Planning a surprise date end-to-end'],
    theme: 'deep',
  },
  {
    prompt: 'What is my phone battery habit before going to sleep?',
    options: ['Always plugged in at 100%', 'Plug in only when it hits 5%', 'Wireless charger on nightstand', 'Forget to charge until morning'],
    theme: 'playful',
  },
  {
    prompt: 'When we land in a brand-new city, what is my very first stop?',
    options: ['Drop bags and hunt the best local cafe', 'Walk the historic center immediately', 'Check into the hotel and unpack neatly', 'Find a rooftop or scenic viewpoint'],
    theme: 'travel',
  },
  {
    prompt: 'What is the main reason I take a screenshot on my phone?',
    options: ['Gift ideas & things to buy later', 'Funny memes to send you', 'Recipes & restaurant spots', 'Flight/booking confirmations'],
    theme: 'deep',
  },
];

export const THIS_OR_THAT_PROMPTS: ThisOrThatPrompt[] = [
  { prompt: 'Morning Fuel', optionA: 'Coffee', optionB: 'Tea / Matcha', theme: 'playful' },
  { prompt: 'Ideal Vacation', optionA: 'Mountains', optionB: 'Beach', theme: 'travel' },
  { prompt: 'Sleep Schedule', optionA: 'Early Bird', optionB: 'Night Owl', theme: 'playful' },
  { prompt: 'Movie Snack', optionA: 'Buttered Popcorn', optionB: 'Chocolate & Candy', theme: 'playful' },
  { prompt: 'Flight Seat', optionA: 'Window', optionB: 'Aisle', theme: 'travel' },
  { prompt: 'Season Vibe', optionA: 'Cozy Sweater Weather', optionB: 'Golden Summer Heat', theme: 'deep' },
  { prompt: 'Messaging Style', optionA: 'Voice Notes', optionB: 'Rapid Texts', theme: 'deep' },
  { prompt: 'Date Night', optionA: 'Dress Up Fine Dining', optionB: 'Hoodies & Street Food', theme: 'playful' },
  { prompt: 'Weekend Alarm', optionA: 'Zero Alarms', optionB: 'Up Early to Use the Day', theme: 'playful' },
  { prompt: 'Home Lighting', optionA: 'Warm Lamps Only', optionB: 'Bright Daylight', theme: 'deep' },
  { prompt: 'Breakfast Champion', optionA: 'Sweet Pancakes & Fruit', optionB: 'Savory Eggs & Toast', theme: 'playful' },
  { prompt: 'Pizza Crust', optionA: 'Thin & Crispy', optionB: 'Thick & Chewy', theme: 'playful' },
  { prompt: 'Music Discovery', optionA: 'Replaying Trusted Favorites', optionB: 'Hunting Fresh Playlists', theme: 'deep' },
  { prompt: 'Texting Speed', optionA: 'Instant Reply', optionB: 'Reply When Free', theme: 'deep' },
  { prompt: 'Show Watching', optionA: 'Binge Whole Season', optionB: 'One Episode a Night', theme: 'playful' },
  { prompt: 'Travel Packing', optionA: 'Carry-On Minimalist', optionB: 'Extra Outfits Just in Case', theme: 'travel' },
  { prompt: 'City Getting Around', optionA: 'Walk 15,000 Steps', optionB: 'Scooter / Transit / Taxi', theme: 'travel' },
  { prompt: 'Hotel Vibe', optionA: 'Historic Boutique Inn', optionB: 'Sleek Modern High-Rise', theme: 'travel' },
];

export const WHOS_MOST_LIKELY_PROMPTS: Array<{ prompt: string; theme: Exclude<CoupleDeckTheme, 'mixed'> }> = [
  { prompt: "Who's most likely to tear up during a heartwarming movie commercial?", theme: 'deep' },
  { prompt: "Who's most likely to adopt a stray puppy on vacation?", theme: 'travel' },
  { prompt: "Who's most likely to say 'we don't need directions' and take a scenic detour?", theme: 'travel' },
  { prompt: "Who's most likely to fall asleep 15 minutes into a movie?", theme: 'playful' },
  { prompt: "Who's most likely to overpack for a two-day trip?", theme: 'travel' },
  { prompt: "Who's most likely to start laughing at the worst possible serious moment?", theme: 'playful' },
  { prompt: "Who's most likely to be ready 10 minutes early for dinner?", theme: 'playful' },
  { prompt: "Who's most likely to order the spiciest item on the menu just to prove a point?", theme: 'playful' },
  { prompt: "Who's most likely to befriend a stranger in the coffee shop line?", theme: 'deep' },
  { prompt: "Who's most likely to spend 20 minutes picking a restaurant and still say 'you choose'?", theme: 'playful' },
  { prompt: "Who's most likely to keep every single concert ticket and travel receipt?", theme: 'deep' },
  { prompt: "Who's most likely to win an argument using obscure trivia facts?", theme: 'playful' },
  { prompt: "Who's most likely to secretly eat the last slice of cake?", theme: 'playful' },
  { prompt: "Who's most likely to plan a surprise party weeks in advance without slipping up?", theme: 'deep' },
  { prompt: "Who's most likely to talk to pets in a full cartoon voice?", theme: 'playful' },
  { prompt: "Who's most likely to forget where they parked the car?", theme: 'playful' },
  { prompt: "Who's most likely to make a full Google Map of cafes before a trip?", theme: 'travel' },
  { prompt: "Who's most likely to suggest dancing in the kitchen at midnight?", theme: 'deep' },
];

export const WAVELENGTH_PROMPTS: WavelengthPrompt[] = [
  { leftLabel: 'Free / Zero Cost', rightLabel: 'Ultra Luxury' },
  { leftLabel: 'Total Morning Person', rightLabel: 'Midnight Owl' },
  { leftLabel: 'Predictable Comfort', rightLabel: 'Wild Adrenaline' },
  { leftLabel: 'Terrible First Date', rightLabel: 'Unforgettable First Date' },
  { leftLabel: 'Cozy Rainy Day', rightLabel: 'Electric Festival Night' },
  { leftLabel: 'Mild & Plain', rightLabel: 'Volcano Spicy' },
  { leftLabel: 'Forgettable Movie', rightLabel: 'Instant Classic' },
  { leftLabel: 'Minimalist Carry-On', rightLabel: 'Moving Trucks Needed' },
  { leftLabel: 'Zero Romantic Vibes', rightLabel: 'Peak Movie Romance' },
  { leftLabel: 'Totally Underrated', rightLabel: 'Overhyped' },
  { leftLabel: 'Low-Effort Snack', rightLabel: 'Five-Course Feast' },
  { leftLabel: 'Awkward Icebreaker', rightLabel: 'Deep Soul Question' },
  { leftLabel: 'Needs 10 Alarms', rightLabel: 'Wakes Up Smiling' },
  { leftLabel: 'Small Talk', rightLabel: '3 AM Philosophy' },
  { leftLabel: 'Tourist Trap', rightLabel: 'Secret Local Gem' },
  { leftLabel: 'Guilty Pleasure', rightLabel: 'High Art Masterpiece' },
];

export const FINISH_SENTENCE_PROMPTS: FinishSentencePrompt[] = [
  { prompt: 'Our perfect lazy Sunday always needs...', theme: 'playful' },
  { prompt: 'The city we both have to visit at least once is...', theme: 'travel' },
  { prompt: 'One tiny thing that instantly makes our day better is...', theme: 'deep' },
  { prompt: 'If we had a food truck together, we would sell...', theme: 'playful' },
  { prompt: 'The song that belongs on our relationship soundtrack is...', theme: 'deep' },
  { prompt: 'If we swapped lives for 24 hours, the funniest moment would be...', theme: 'playful' },
  { prompt: 'Our go-to comfort meal after a chaotic day is...', theme: 'playful' },
  { prompt: 'Ten years from now, our favorite shared hobby will be...', theme: 'deep' },
  { prompt: 'The bravest adventure we would say yes to tomorrow is...', theme: 'travel' },
  { prompt: 'If our pet could talk, its first complaint about us would be...', theme: 'playful' },
  { prompt: 'The one snack we never let run out at home is...', theme: 'playful' },
  { prompt: 'The souvenir we always hunt for when traveling is...', theme: 'travel' },
  { prompt: 'A moment together I would gladly relive every week is...', theme: 'deep' },
];

export const EMOJI_CHARADES_PROMPTS: TaggedPhrasePrompt[] = [
  { phrase: 'Midnight Pizza', category: 'Food & Cravings', theme: 'playful' },
  { phrase: 'Paris Honeymoon', category: 'Travel & Getaways', theme: 'travel' },
  { phrase: 'Beach Sunset', category: 'Romance', theme: 'travel' },
  { phrase: 'Movie Night', category: 'Cozy Date', theme: 'playful' },
  { phrase: 'Road Trip', category: 'Adventure', theme: 'travel' },
  { phrase: 'Coffee Date', category: 'Everyday Love', theme: 'playful' },
  { phrase: 'Starry Camping', category: 'Adventure', theme: 'travel' },
  { phrase: 'Rainy Picnic', category: 'Cozy Date', theme: 'deep' },
  { phrase: 'Karaoke Duet', category: 'Night Out', theme: 'playful' },
  { phrase: 'Roller Coaster', category: 'Theme Park', theme: 'playful' },
  { phrase: 'Sunday Pancakes', category: 'Morning Ritual', theme: 'playful' },
  { phrase: 'Snowy Cabin', category: 'Winter Escape', theme: 'travel' },
  { phrase: 'Candlelight Dinner', category: 'Romance', theme: 'deep' },
  { phrase: 'Sushi Night', category: 'Food & Cravings', theme: 'playful' },
  { phrase: 'Botanical Garden', category: 'Weekend Walk', theme: 'deep' },
  { phrase: 'Morning Jog', category: 'Lifestyle', theme: 'playful' },
  { phrase: 'Boat Ride', category: 'Coastal Trip', theme: 'travel' },
  { phrase: 'Ice Cream Walk', category: 'Sweet Treat', theme: 'playful' },
  { phrase: 'Haunted House', category: 'Spooky Fun', theme: 'playful' },
  { phrase: 'Board Game Night', category: 'Cozy Date', theme: 'playful' },
  { phrase: 'Venice Gondola', category: 'Travel & Getaways', theme: 'travel' },
  { phrase: 'Airport Lounge', category: 'Travel & Getaways', theme: 'travel' },
  { phrase: 'Rooftop Jazz', category: 'Night Out', theme: 'deep' },
  { phrase: 'Love Letter', category: 'Romance', theme: 'deep' },
  { phrase: 'Mountain Sunrise', category: 'Adventure', theme: 'travel' },
  { phrase: 'Taco Tuesday', category: 'Food & Cravings', theme: 'playful' },
  { phrase: 'Hot Air Balloon', category: 'Bucket List', theme: 'travel' },
  { phrase: 'Baking Cookies', category: 'Kitchen Chaos', theme: 'playful' },
];

export const SKETCH_PROMPTS: TaggedPhrasePrompt[] = [
  { phrase: 'Eiffel Tower', category: 'Landmark', theme: 'travel' },
  { phrase: 'Campfire', category: 'Outdoors', theme: 'travel' },
  { phrase: 'Espresso Cup', category: 'Cafe', theme: 'playful' },
  { phrase: 'Bicycle for Two', category: 'Date Idea', theme: 'deep' },
  { phrase: 'Lighthouse', category: 'Coastline', theme: 'travel' },
  { phrase: 'Hot Air Balloon', category: 'Adventure', theme: 'travel' },
  { phrase: 'Pizza Slice', category: 'Food', theme: 'playful' },
  { phrase: 'Sunset Palm Tree', category: 'Beach', theme: 'travel' },
  { phrase: 'Vinyl Record', category: 'Music', theme: 'deep' },
  { phrase: 'Polaroid Camera', category: 'Memories', theme: 'deep' },
  { phrase: 'Sailboat', category: 'Ocean', theme: 'travel' },
  { phrase: 'Birthday Cake', category: 'Celebration', theme: 'playful' },
  { phrase: 'Paper Airplane', category: 'Playful', theme: 'playful' },
  { phrase: 'Umbrella in Rain', category: 'Cozy', theme: 'deep' },
  { phrase: 'Crescent Moon', category: 'Night Sky', theme: 'deep' },
  { phrase: 'Guitar', category: 'Music', theme: 'deep' },
  { phrase: 'Passport', category: 'Travel', theme: 'travel' },
  { phrase: 'Sushi Roll', category: 'Food', theme: 'playful' },
  { phrase: 'Ferris Wheel', category: 'Carnival', theme: 'playful' },
  { phrase: 'Heart Lock', category: 'Romance', theme: 'deep' },
  { phrase: 'Croissant', category: 'Bakery', theme: 'travel' },
  { phrase: 'Telescope', category: 'Stargazing', theme: 'deep' },
  { phrase: 'Snowglobe', category: 'Keepsake', theme: 'deep' },
  { phrase: 'Suitcase', category: 'Travel', theme: 'travel' },
  { phrase: 'Wine Glass', category: 'Dinner', theme: 'deep' },
  { phrase: 'Roller Skates', category: 'Retro Date', theme: 'playful' },
];

export const MEMORY_SYMBOLS: string[] = [
  '🌹', '🌙', '☕', '🍕', '✈️', '🎵', '🧭', '🕯️',
  '🌊', '🍓', '🎲', '💎', '🦊', '🌈', '🏰', '🪐',
];
