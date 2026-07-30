const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

const postTemplates = {
  facebook: (locality, topics) => [
    `📢 Local Update: ${locality}\n\nHey everyone! Here's what's happening around ${locality} today:\n\n🔹 ${topics[0]}\n🔹 ${topics[1]}\n🔹 ${topics[2]}\n\nWe're committed to keeping you informed about everything ${locality}. Drop your thoughts in the comments! 👇\n\n#${locality.replace(/\s/g, '')} #LocalNews #CommunityFirst`,
    `🌟 Spotlight on ${locality}!\n\nDid you know? ${topics[0]} is one of the hottest topics in ${locality} right now. We're here to help you stay ahead of the curve.\n\n${topics[1]} — this is changing the way our community operates.\n\nAnd ${topics[2]} — something every resident should know about!\n\nTag someone who needs to see this! 📍\n\n#${locality.replace(/\s/g, '')} #Trending #StayInformed`,
    `☀️ Good morning from ${locality}!\n\nHere are your 3 daily must-know topics:\n\n1️⃣ ${topics[0]}\n2️⃣ ${topics[1]}\n3️⃣ ${topics[2]}\n\nWhich one affects you most? Let us know below!\n\n#MorningUpdate #${locality.replace(/\s/g, '')} #DailyDigest`
  ],
  instagram: (locality, topics) => [
    `📍 ${locality} Daily Update 📍\n\n━━━━━━━━━━━━━━━━━━\n🔥 TRENDING TODAY:\n\n1. ${topics[0]}\n2. ${topics[1]}\n3. ${topics[2]}\n\n━━━━━━━━━━━━━━━━━━\nStay connected with what matters in ${locality}! \n\n#${locality.replace(/\s/g, '')} #LocalLife #TrendingNow #Community #DailyUpdate`,
    `✨ ${locality} SPOTLIGHT ✨\n\n━━━━━━━━━━━━━━\nWhat's hot in ${locality} this week:\n\n⭐ ${topics[0]}\n⭐ ${topics[1]}\n⭐ ${topics[2]}\n\n━━━━━━━━━━━━━━\nDouble tap if you love ${locality}! ❤️\n\n#${locality.replace(/\s/g, '')} #LocalVibes #CommunityFirst #Explore`,
    `🌆 ${locality} — Today's Top Stories 🌆\n\n━━━━━━━━━━━━━━━━\n📰 ${topics[0]}\n📰 ${topics[1]}\n📰 ${topics[2]}\n\n━━━━━━━━━━━━━━━━\nSave this post for later! 📌\n\n#${locality.replace(/\s/g, '')} #LocalNews #StayUpdated #Community`
  ],
  twitter: (locality, topics) => [
    `📍 ${locality} Update:\n1️⃣ ${topics[0]}\n2️⃣ ${topics[1]}\n3️⃣ ${topics[2]}\n\nStay tuned for more local insights! #${locality.replace(/\s/g, '')}`,
    `🔥 What's happening in ${locality}:\n\n• ${topics[0]}\n• ${topics[1]}\n• ${topics[2]}\n\nFollow for daily ${locality} updates! 🎯`,
    `📡 ${locality} Daily Brief:\n\n${topics[0]}\n${topics[1]}\n${topics[2]}\n\nRT if you're from ${locality}! 🔄 #LocalTwitter`
  ]
};

const imagePromptTemplates = [
  (locality, topic) => `Photo-realistic 3D render of ${locality} cityscape at golden hour, modern buildings with warm lighting, volumetric rays, depth of field, cinematic composition, ultra-detailed 8K, professional photography style --ar 16:9`,
  (locality, topic) => `3D rendered aerial view of ${locality} downtown district, people walking on streets, vibrant city life, sunny day, detailed architecture,高度逼真, octane render, cinematic lighting, 8K --ar 16:9`,
  (locality, topic) => `3D isometric illustration of ${locality} community hub, modern design, greenery, people interacting, warm color palette, detailed textures, blender render, concept art quality --ar 16:9`,
  (locality, topic) => `Cinematic 3D render of ${locality} landmark at sunset, dramatic lighting, lens flare, atmospheric perspective, ultra realistic, v-ray render, 8K, professional photography --ar 16:9`,
  (locality, topic) => `Futuristic 3D visualization of ${locality} skyline, neon lights at dusk, reflections on glass buildings, cyberpunk aesthetic, detailed textures, volumetric fog, 8K --ar 16:9`,
  (locality, topic) => `3D product showcase style render featuring elements representing ${topic} in ${locality}, clean composition, soft studio lighting, minimalist background, product photography style, 8K --ar 16:9`,
  (locality, topic) => `Wide-angle 3D render of ${locality} street scene, local businesses, people engaged in daily activities, warm sunlight, realistic textures, architectural detail, cinematic color grading --ar 16:9`,
  (locality, topic) => `3D clay render style illustration of ${locality} ${topic} concept, soft lighting, pastel colors, clean geometric shapes, minimal design, white background, 8K render --ar 16:9`
];

function generatePostContent(platform, locality, topics) {
  const templates = postTemplates[platform];
  if (!templates) return null;
  const idx = Math.floor(Math.random() * templates.length);
  return templates[idx](locality, topics);
}

function generateImagePrompt(locality, topic) {
  const idx = Math.floor(Math.random() * imagePromptTemplates.length);
  return imagePromptTemplates[idx](locality, topic);
}

function generateScheduledTimes(count = 3) {
  const times = [];
  const now = new Date();
  for (let i = 0; i < count; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() + i);
    d.setHours(9 + Math.floor(Math.random() * 10), Math.floor(Math.random() * 60), 0, 0);
    times.push(d.toISOString().slice(0, 19).replace('T', ' '));
  }
  return times;
}

export async function generatePosts({ locality, topics, platforms, count = 1 }) {
  const results = [];

  for (const platform of platforms) {
    for (let i = 0; i < count; i++) {
      const content = generatePostContent(platform, locality, topics);
      const topic = topics[i % topics.length];
      const imagePrompt = generateImagePrompt(locality, topic);
      const scheduledAt = generateScheduledTimes(count)[i];

      results.push({
        platform,
        content,
        imagePrompt,
        scheduledAt,
        locality,
        topic
      });
    }
  }

  return results;
}

export async function generateWithAI({ locality, topics, platforms, count = 1 }) {
  if (!OPENAI_API_KEY) {
    return generatePosts({ locality, topics, platforms, count });
  }

  try {
    const { default: OpenAI } = await import('openai');
    const openai = new OpenAI({ apiKey: OPENAI_API_KEY });
    const results = [];

    for (const platform of platforms) {
      for (let i = 0; i < count; i++) {
        const topic = topics[i % topics.length];
        const prompt = `Write a ${platform} post about ${locality} covering these topics: ${topics.join(', ')}. Focus on "${topic}". Make it engaging with relevant hashtags. Keep it concise.`;

        const completion = await openai.chat.completions.create({
          model: 'gpt-4',
          messages: [
            { role: 'system', content: `You are a social media manager for ${locality}. Write engaging posts.` },
            { role: 'user', content: prompt }
          ],
          max_tokens: 200
        });

        const content = completion.choices[0].message.content;
        const imagePrompt = generateImagePrompt(locality, topic);
        const scheduledAt = generateScheduledTimes(count)[i];

        results.push({ platform, content, imagePrompt, scheduledAt, locality, topic });
      }
    }

    return results;
  } catch (err) {
    console.error('AI generation failed, using templates:', err.message);
    return generatePosts({ locality, topics, platforms, count });
  }
}