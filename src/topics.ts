// The interests people can pick, and the words that put an ad under each one.
// Words match whole words only; a plural "s" is allowed automatically.
export type Topic = { id: string; label: string; words: string[] };

const topic = (label: string, words: string): Topic => ({ id: label.toLowerCase(), label, words: words.split(',').map(w => w.trim()) });

export const TOPICS: Topic[] = [
  topic('Tech', 'tech, technology, laptop, computer, phone, smartphone, tablet, software, app, ai, gadget, headphone, earbud, camera, vpn, antivirus, internet, wifi, 5g, smartwatch, cloud, coding'),
  topic('AI', 'ai, a.i., artificial intelligence, chatbot, chatgpt, openai, claude, anthropic, gemini, copilot, midjourney, perplexity, llm, machine learning, generative, deepfake, ai-powered, neural network'),
  topic('Gaming', 'game, gaming, gamer, playstation, xbox, nintendo, steam, console, esports, rpg, multiplayer, roblox, minecraft'),
  topic('Fitness', 'fitness, gym, workout, exercise, running, runner, yoga, protein, training, athlete, sportswear, cycling, treadmill, marathon, muscle'),
  topic('Wellness', 'wellness, wellbeing, well-being, meditation, meditate, mindfulness, mindful, yoga, pilates, sleep, relaxation, relax, stress, self-care, self care, spa, massage, breathwork, mental health, therapy, sauna, journaling, vitamin, supplement'),
  topic('Sports', 'sport, football, soccer, basketball, baseball, hockey, tennis, golf, volleyball, rugby, cricket, boxing, wrestling, nfl, nba, wnba, mlb, nhl, mls, fifa, ufc, ncaa, espn, stadium, league, championship, playoff, super bowl, world cup, olympics, jersey, sneaker'),
  topic('Food', 'food, restaurant, recipe, pizza, burger, coffee, tea, snack, drink, meal, grocery, groceries, cooking, chocolate, chicken, delivery, kitchen, taco, beverage'),
  topic('Travel', 'travel, flight, hotel, vacation, holiday, airline, cruise, resort, trip, booking, airport, tourism, luggage, destination'),
  topic('Fashion', 'fashion, clothing, clothes, shoe, sneaker, dress, dresses, jean, jacket, style, outfit, apparel, jewelry, handbag, watches, wear'),
  topic('Beauty', 'beauty, makeup, skincare, skin, cosmetic, hair, shampoo, perfume, fragrance, lipstick, serum, moisturizer, razor, shave'),
  topic('Finance', 'finance, bank, banking, credit card, loan, mortgage, invest, investing, investment, insurance, stock, crypto, bitcoin, budget, tax, taxes, savings, retirement'),
  topic('Education', 'education, course, learn, learning, school, college, university, universities, degree, tutor, language, class, classes, student, study, lesson'),
  topic('Home', 'home, furniture, mattress, mattresses, sofa, decor, garden, cleaning, vacuum, appliance, bedroom, renovation, diy, tool, paint'),
  topic('Cars', 'car, truck, suv, vehicle, auto, automotive, ev, electric vehicle, tire, motorcycle, dealership, sedan, hybrid'),
  topic('Entertainment', 'movie, film, music, concert, streaming, series, theater, theatre, show, tv, podcast, album, festival, netflix, disney, hulu, trailer'),
  topic('Health', 'health, healthcare, medicine, doctor, vitamin, supplement, wellness, sleep, therapy, therapist, pharmacy, medical, dental, prescription, allergy'),
  topic('Pets', 'pet, dog, cat, puppy, kitten, puppies, vet, veterinary, kibble, litter'),
  topic('Business', 'business, businesses, marketing, startup, entrepreneur, crm, payroll, ecommerce, website builder, office, enterprise, accounting, hiring, small business'),
];
