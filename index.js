import 'dotenv/config';
import {
  Client,
  GatewayIntentBits,
  Partials,
  ActivityType,
  ActionRowBuilder,
  TextInputBuilder,
  TextInputStyle,
  ModalBuilder,
  EmbedBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ChannelType,
  PermissionFlagsBits,
  PermissionsBitField,
  Events
} 
from 'discord.js';
import { joinVoiceChannel, getVoiceConnection } from '@discordjs/voice';
import express from 'express';

const app = express();
app.listen(process.env.PORT || 9700, () => console.log('Express server running'));

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessageReactions
  ],
  partials: [Partials.Channel, Partials.Message]
});

// -------------------- Config --------------------
const logChannelId = process.env.LOG_CHANNEL_ID;
const cezaliRoleId = process.env.CEZALI_ROLE_ID;
const kayitsizRoleId = process.env.KAYITSIZ_ROLE_ID;
const erkekRoleId = process.env.ERKEK_ROLE_ID;
const kizRoleId = process.env.KIZ_ROLE_ID;
const muafRoleId = process.env.MUAF_ROLE_ID;
const yetkiliRoles = process.env.YETKILI_ROLE_IDS ? process.env.YETKILI_ROLE_IDS.split(',') : [];
const prefix = '.';

// : jail sürelerini saklamak için
const jailTimers = new Map();

// : ceza geçmişi (in-memory). Kalıcı depolama yok.
const punishments = new Map(); // key: userId -> value: [punishmentObjects]

// -------------------- Ready --------------------
client.once(Events.ClientReady, () => {
  console.log(`Logged in as ${client.user.tag}`);
  client.user.setActivity('💎 A V E N G E R S 💎 Geliştiriyor', { type: ActivityType.Watching });
});

// -------------------- Yeni Üye --------------------
client.on(Events.GuildMemberAdd, async (member) => {
  try {
    const kayitsizRole = member.guild.roles.cache.get(kayitsizRoleId);
    if (kayitsizRole) await member.roles.add(kayitsizRole).catch(()=>{});
    const sunucuTag = "★";
    await member.setNickname(`${sunucuTag} İsim | Yaş`).catch(()=>{});
  } catch (e) { console.log('guildMemberAdd err', e); }
});

// -------------------- Rol Koruma --------------------
client.on("roleDelete", async (role) => {
  try {
    const cezaliRoleId = process.env.CEZALI_ROLE_ID;
    const logChannelId = process.env.LOG_CHANNEL_ID;

    const auditLogs = await role.guild.fetchAuditLogs({
      type: 32, // RoleDelete
      limit: 1,
    });
    const entry = auditLogs.entries.first();
    if (!entry) return;

    const executor = entry.executor;
    const member = await role.guild.members.fetch(executor.id).catch(() => null);

    // 🧩 Koruma dışı (izinli) rollerin ID'leri
    const allowedRoles = [
      "1381923007085412452", // Kurucu
    ];

    // Eğer üyenin izinli rolleri varsa, korumayı atla
    if (member && member.roles.cache.some(r => allowedRoles.includes(r.id))) {
      console.log(`✅ ${member.user.tag} istisna rolde, rol koruma devre dışı.`);
      return;
    }

    // Silinmeden önceki üyeleri kaydet
    const affectedMembers = role.guild.members.cache.filter((m) =>
      m.roles.cache.has(role.id)
    );

    // Rolü yeniden oluştur
    const roleData = {
      name: role.name,
      color: role.color,
      hoist: role.hoist,
      permissions: role.permissions,
      mentionable: role.mentionable,
      position: role.rawPosition,
    };

    const newRole = await role.guild.roles.create(roleData);

    // Üyelere geri dağıt
    for (const m of affectedMembers.values()) {
      await m.roles.add(newRole).catch(() => {});
    }

    // Sileni cezalıya at
    if (member) {
      const jailRole = role.guild.roles.cache.get(cezaliRoleId);
      if (jailRole && member.manageable) {
        await member.roles.set([jailRole]).catch(() => {});
      }
    }

    // Log kanalı
    const logChannel = await role.guild.channels.fetch(logChannelId).catch(() => null);
    if (logChannel) {
      logChannel.send(
        `🚨 Rol silindi: **${role.name}** | Silen: ${executor.tag} → cezalıya atıldı. Rol yeniden oluşturuldu ve üyelerine geri verildi.`
      );
    }
  } catch (err) {
    console.error("Rol koruma hatası:", err);
  }
});


// -------------------- Kanal Koruma --------------------
client.on("channelDelete", async (channel) => {
  try {
    const cezaliRoleId = process.env.CEZALI_ROLE_ID;
    const logChannelId = process.env.LOG_CHANNEL_ID;

    const auditLogs = await channel.guild.fetchAuditLogs({
      type: 12, // ChannelDelete
      limit: 1,
    });
    const entry = auditLogs.entries.first();
    if (!entry) return;

    const executor = entry.executor;
    const member = await channel.guild.members.fetch(executor.id).catch(() => null);

    // 🧩 Koruma dışı (izinli) rollerin ID'leri
    const allowedRoles = [
      "1381923007085412452", // Kurucu
    ];

    // Eğer üyenin izinli rolleri varsa, kanal korumayı atla
    if (member && member.roles.cache.some(r => allowedRoles.includes(r.id))) {
      console.log(`✅ ${member.user.tag} istisna rolde, kanal koruma devre dışı.`);
      return;
    }

    // Kanalı yeniden oluştur
    await channel.guild.channels.create({
      name: channel.name,
      type: channel.type,
      parent: channel.parentId || null,
      position: channel.rawPosition,
      topic: channel.topic || null,
      nsfw: channel.nsfw || false,
      rateLimitPerUser: channel.rateLimitPerUser || 0,
      permissionOverwrites: channel.permissionOverwrites.cache.map((po) => po.toJSON()),
    });

    // Sileni cezalıya at
    if (member) {
      const jailRole = channel.guild.roles.cache.get(cezaliRoleId);
      if (jailRole && member.manageable) {
        await member.roles.set([jailRole]).catch(() => {});
      }
    }

    // ✅ Log kısmı
    const logChannel = await channel.guild.channels.fetch(logChannelId).catch(() => null);
    if (logChannel) {
      logChannel.send(
        `🚨 Kanal silindi: **${channel.name}** | Silen: ${executor.tag} → cezalıya atıldı. Kanal yeniden oluşturuldu.`
      );
    }
  } catch (err) {
    console.error("Kanal koruma hatası:", err);
  }
});


// -------------------- Yardımcı Fonksiyonlar --------------------
function hasAnyYetkiliRole(member) {
  if(!member) return false;
  if(member.id === member.guild.ownerId) return true;
  if(member.permissions.has(PermissionsBitField.Flags.Administrator)) return true;
  return member.roles.cache.some(r => yetkiliRoles.includes(r.id));
}

// punishment kaydını ekleyen yardımcı
async function addPunishment(guild, punishedId, punisherId = null, reason = 'Belirtilmedi', durationMs = 0) {
  try {
    const startAt = new Date();
    const endAt = durationMs > 0 ? new Date(startAt.getTime() + durationMs) : null;

    // DM at
    const member = await guild.members.fetch(punishedId).catch(() => null);
    const punisher = punisherId ? await guild.members.fetch(punisherId).catch(() => null) : null;
    const guildName = guild.name || 'Sunucu';
    const punisherStr = punisher ? `<@${punisher.id}>` : 'Sistem / Otomatik';

    // Türkiye saatine göre
    const tzOptions = { timeZone: 'Europe/Istanbul', hour12: false };
    const startStr = startAt.toLocaleString('tr-TR', tzOptions);
    const endStr = endAt ? endAt.toLocaleString('tr-TR', tzOptions) : 'Süresiz / belirtilmedi';

    const dmText = [
      `❗️ Merhabalar 
    Sunucumuzun içinde kurallara uymadığınız için işlem gördünüz.`,
      `Haksız işlem uygulandığını düşünüyorsanız cezalı kanalına yazabilir veya cezalı seste yetkili arkadaşlarımızı bekleyebilirsiniz.\n`,
      `**Sunucu**: *${guildName}*`,
      `**Ceza atan yetkili**: *${punisherStr}*`,
      `**Ceza sebebi**: *${reason}*`,
      `**Ceza süresi**: *${startStr} - ${endStr}*`
    ].join('\n');

    if(member && !member.user.bot) {
      await member.send({ content: dmText }).catch(() => {});
    }

    // Log kanalı
    const logChannel = guild.channels.cache.get(logChannelId);
    if(logChannel) {
      const logMsg = [
        `⚠️ **CEZA**`,
        `Kullanıcı: <@${punishedId}> (${punishedId})`,
        `Cezayı veren: ${punisherStr}`,
        `Sebep: ${reason}`,
        `Başlangıç: ${startStr}`,
        `Bitiş: ${endStr}`
      ].join('\n');
      await logChannel.send({ content: logMsg }).catch(() => {});
    }

    // ceza kaydı objesi
    const rec = {
      userId: punishedId,
      moderatorId: punisherId,
      reason,
      startAt: startAt.toISOString(),
      endAt: endAt ? endAt.toISOString() : null,
      active: true
    };

    // memory store
    if(!punishments.has(punishedId)) punishments.set(punishedId, []);
    punishments.get(punishedId).push(rec);

    return rec;
  } catch (e) {
    console.log('addPunishment err', e);
    return null;
  }
}

// cezalandırma yapan fonksiyon (ör. yetki suiistimali)
async function punishExecutor(guild, executorId, reason = 'Yetkisiz işlem', durationMs = 0) {
  try {
    const execMember = await guild.members.fetch(executorId).catch(() => null);
    if(!execMember) return;
    if(muafRoleId && execMember.roles.cache.has(muafRoleId)) return; // muaf ise atla
    // cezalı role ver
    if(cezaliRoleId) {
      await execMember.roles.set([cezaliRoleId]).catch(() => {});
    }
    // kaydet ve DM/Log at
    await addPunishment(guild, executorId, null, reason, durationMs);
  } catch (e) {
    console.log('punishExecutor err', e);
  }
}
// -------------------- Mesaj Komutları --------------------
client.on(Events.MessageCreate, async (message) => {
  if(!message.guild || message.author.bot) return;
  if(!message.content.startsWith(prefix)) return;

  const args = message.content.slice(prefix.length).trim().split(/ +/g);
  const cmd = args.shift().toLowerCase();
  const memberHasYetkili = hasAnyYetkiliRole(message.member);

  // hedef kullanıcıyı id veya mention ile al
  let target = null;
  if(args[0]) {
    target = message.mentions.members.first();
    if(!target) {
      try { target = await message.guild.members.fetch(args[0]); } catch(e){ target = null; }
    }
  }

  // -------------------- Kayıt Komutu: .k veya .kayıt --------------------
  if(cmd === 'k' || cmd === 'kayıt') {
    if(!memberHasYetkili) return message.reply('Yetkin yok.');
    if(!args[0]) return message.reply('Kullanıcı ID veya mention girin. Örn: .k <id> İsim Yaş');
    if(!target) return message.reply('Kullanıcı bulunamadı.');
    // parse isim ve yaş
    const isim = args[1] || target.user.username;
    const yas = args[2] || 'Yaş';
    // Butonlu erkek/kız seçenekli kutucuk
    const row = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder().setCustomId(`k_reg_erkek_${target.id}_${isim}_${yas}`).setLabel('Erkek').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(`k_reg_kiz_${target.id}_${isim}_${yas}`).setLabel('Kız').setStyle(ButtonStyle.Danger)
      );
    const msg = await message.channel.send({ content: `${target} için cinsiyet seçin (isim: ${isim} | yaş: ${yas})`, components: [row] });

    const filter = i => (i.customId.startsWith('k_reg_')) && i.user.id === message.author.id;
    const collector = msg.createMessageComponentCollector({ filter, time: 60000 });

    collector.on('collect', async i => {
      try {
        const parts = i.customId.split('_'); // ['k','reg','erkek','<id>',isim,yas]
        const which = parts[2];
        const uid = parts[3];
        if(uid !== target.id) return i.reply({ content: 'Hedef uyuşmuyor.', ephemeral: true });
        if(which === 'erkek') await target.roles.add(erkekRoleId).catch(()=>{});
        if(which === 'kiz') await target.roles.add(kizRoleId).catch(()=>{});
        await target.roles.remove(kayitsizRoleId).catch(()=>{});
        await target.setNickname(`${isim} | ${yas}`).catch(()=>{});
        await i.update({ content: `${target} başarıyla kayıt edildi!`, components: [] });
      } catch(e){
        console.log('kayıt collect err', e);
        await i.followUp({ content: 'Kayıt sırasında hata oluştu.', ephemeral:true });
      }
    });

    collector.on('end', collected => {
      if(collected.size === 0) msg.edit({ content: 'Zaman doldu, kayıt iptal edildi.', components: [] });
    });
  }

  // -------------------- Jail Komutu: Select Menu ile --------------------
  // Kullanım: .jail <id>
  if(cmd === 'jail') {
    if(!memberHasYetkili) return message.reply('Yetkin yok.');
    if(!target) return message.reply('Kullanıcı bulunamadı.');

    // Select menu seçenekleri
    const select = new StringSelectMenuBuilder()
      .setCustomId(`jail_select_${target.id}`)
      .setPlaceholder('Jail süresini seçin...')
      .addOptions([
        { label: '| DİĞER |', value: 'süresiz', description: '*Süresiz*' },
        { label: '| DDK/MDK |', value: '1 hafta', description: '*7 Gün*' },
        { label: '| TACİZ |', value: '3 gün', description: '*3 Gün*' },
        { label: '| AĞIR HAKARET |', value: '1 gün', description: '*1 Gün*' },
        { label: '| KURALLARA UYMAMAK |', value: '12 saat', description: '*12 Saat*' },
        { label: '| KIŞKIRTMA/TROLL |', value: '3 saat', description: '*3 Saat*' }
      ]);

    const row = new ActionRowBuilder().addComponents(select);
    const msg = await message.channel.send({ content: `${target} için jail süresini seçin:`, components: [row] });

    const filter = i => i.customId === `jail_select_${target.id}` && i.user.id === message.author.id;
    const collector = msg.createMessageComponentCollector({ filter, time: 60000, max: 1 });

    collector.on('collect', async (i) => {
      try {
        const choice = i.values[0];
        let duration = 0;
        switch(choice) {
          case 'süresiz': duration = 0; break;
          case '1 hafta': duration = 7*24*60*60*1000; break;
          case '3 gün': duration = 3*24*60*60*1000; break;
          case '1 gün': duration = 24*60*60*1000; break;
          case '12 saat': duration = 12*60*60*1000; break;
          case '3 saat': duration = 3*60*60*1000; break;
          default: duration = 0;
        }

        // uygulama: cezalı role ver
        await target.roles.set([cezaliRoleId]).catch(()=>{});
        await i.update({ content: `${target} *Cezalıya atıldı*. 
    ✅ *Süre* = ${choice}`, components: [] });

        // ceza kaydı ekle (punisher = işlem yapan message.author)
        await addPunishment(message.guild, target.id, message.author.id, `Jail: ${choice}`, duration);

        // zamanlayıcı - süre dolunca güncel üyeyi çekip kayıtsıza çevir ve ceza kaydını pasif yap
        if(duration > 0) {
          if(jailTimers.has(target.id)) clearTimeout(jailTimers.get(target.id));
          const timeout = setTimeout(async () => {
            try {
              const g = msg.guild;
              const fresh = await g.members.fetch(target.id).catch(()=>null);
              if(fresh && fresh.roles.cache.has(cezaliRoleId)) {
                await fresh.roles.set([kayitsizRoleId]).catch(()=>{});
                await fresh.send('Jail süreniz doldu, artık kayıtsızsınız.').catch(()=>{});
              }
              // ceza kaydını pasifleştir
              const arr = punishments.get(target.id) || [];
              for(const p of arr) {
                if(p.active && p.endAt && new Date(p.endAt) <= new Date()) p.active = false;
              }
            } catch(e){ console.log('jail timeout err', e); }
            jailTimers.delete(target.id);
          }, duration);
          jailTimers.set(target.id, timeout);
        }

      } catch(e) {
        console.log('jail collect err', e);
        await i.reply({ content: 'Jail işlemi sırasında hata oluştu.', ephemeral: true });
      }
    });

    collector.on('end', collected => {
      if(collected.size === 0) msg.edit({ content: 'Zaman doldu, jail işlemi iptal edildi.', components: [] });
    });
  }

  // -------------------- Unjail --------------------
  if(cmd === 'unjail') {
    if(!memberHasYetkili) return message.reply('Yetkin yok.');
    if(!target) return message.reply('Kullanıcı bulunamadı.');

    if(jailTimers.has(target.id)) {
      clearTimeout(jailTimers.get(target.id));
      jailTimers.delete(target.id);
    }
    await target.roles.set([kayitsizRoleId]).catch(()=>{});

    // ceza kaydını pasifleştir
    const arr = punishments.get(target.id) || [];
    for(const p of arr) if(p.active) p.active = false;

    message.channel.send(`${target} jailden çıkarıldı ve kayıtsız rol verildi.`);
  }

  // -------------------- Ban / Kick --------------------
  if(cmd === 'ban') {
    if(!memberHasYetkili) return message.reply('Yetkin yok.');
    if(!target) return message.reply('Kullanıcı bulunamadı.');
    const reason = args.slice(1).join(' ') || 'Belirtilmemiş';
    await target.ban({ reason }).catch(()=>{});
    await target.send(`Sunucudan banlandınız. Sebep: ${reason}`).catch(()=>{});
    // kaydet
    await addPunishment(message.guild, target.id, message.author.id, `Ban: ${reason}`, 0);
    message.channel.send(`${target} banlandı.`);
  }

  if(cmd === 'kick') {
    if(!memberHasYetkili) return message.reply('Yetkin yok.');
    if(!target) return message.reply('Kullanıcı bulunamadı.');
    const reason = args.slice(1).join(' ') || 'Belirtilmemiş';
    await target.kick(reason).catch(()=>{});
    await target.send(`Sunucudan atıldınız. Sebep: ${reason}`).catch(()=>{});
    await addPunishment(message.guild, target.id, message.author.id, `Kick: ${reason}`, 0);
    message.channel.send(`${target} sunucudan atıldı.`);
  }

  // -------------------- Voice join / leave --------------------
  if(cmd === 'katıl') {
    if(!message.member.voice.channel) return message.reply('Ses kanalında olmalısın.');
    joinVoiceChannel({
      channelId: message.member.voice.channel.id,
      guildId: message.guild.id,
      adapterCreator: message.guild.voiceAdapterCreator
    });
    message.channel.send('Bot ses kanalına katıldı.');
  }

  if(cmd === 'çık') {
    const connection = getVoiceConnection(message.guild.id);
    if(connection) connection.destroy();
    message.channel.send('Bot ses kanalından ayrıldı.');
  }

  // -------------------- Duyuru DM --------------------
  if(cmd === 'duyurudm') {
    if(!memberHasYetkili) return message.reply('Yetkin yok.');
    const text = args.join(' ');
    if(!text) return message.reply('Mesaj girin.');
    message.guild.members.cache.forEach(member => {
      if(!member.user.bot) member.send(text).catch(()=>{});
    });
    message.channel.send('Duyuru DM olarak gönderildi.');
  }

  // -------------------- Cezalar Görüntüleme --------------------
  // .cezalar  => kendi cezalarını (aktif olanlar) listeler
  // .cezalar <id|mention> => belirtilen kişinin cezalarını listeler
  if(cmd === 'cezalar') {
    let lookupId = message.author.id;
    if(args[0]) {
      const mention = message.mentions.members.first();
      if(mention) lookupId = mention.id;
      else lookupId = args[0];
    }
    const arr = punishments.get(lookupId) || [];
    if(arr.length === 0) {
      if(lookupId === message.author.id) return message.reply('Şu anda kayıtlı cezanız yok.');
      return message.reply('Bu kullanıcıya ait ceza kaydı bulunamadı.');
    }

    // formatla
    const lines = arr.slice().reverse().map(p => {
      const activeStr = p.active ? '✅ Aktif ceza' : '❌ Pasif ceza';
      const endStr = p.endAt ? p.endAt : 'Süresiz';
      return `• ${activeStr} | **Sebep**: ${p.reason} 
      | **Başlangıç**: ${p.startAt} 
      | **Bitiş**: ${endStr}`;
    }).slice(0, 12); // uzun mesajları kes

    const header = lookupId === message.author.id ? 'Kendi ceza geçmişin:' : `${lookupId} kullanıcısının ceza geçmişi:`;
    return message.channel.send(`${header}\n${lines.join('\n')}`);
  }
});

// -------------------- Yasaklı Kelime Guard --------------------
client.on(Events.MessageCreate, async message => {
  if(message.author.bot) return;
  const yasakli = ['.gg','/gg','sunucumuza','allahını','peygamberini','kitabını','kuranını','discord.gg','Muhammedini'];
  if(yasakli.some(word => message.content.toLowerCase().includes(word))) {
    const member = message.member;
    if(!member) return;
    if(member.roles.cache.has(muafRoleId)) return;
    try {
      if(cezaliRoleId) await member.roles.set([cezaliRoleId]).catch(()=>{});
      // ceza kaydı ekle
      await addPunishment(message.guild, member.id, null, 'Yasaklı kelime kullanımı', 0);
    } catch { }
    message.delete().catch(()=>{});
    const logChannel = message.guild.channels.cache.get(logChannelId);
    if(logChannel) logChannel.send(`${message.author.tag} yasaklı kelime kullandı ve cezalandırıldı.`);
  }
});

// AVENGERS SPECİAL 

const tempVoiceData = new Map(); // userId -> channelId
const specialVoiceChannels = new Set(); // sadece özel odaların ID’lerini tutar

client.on(Events.MessageCreate, async (message) => {
  if (!message.content.startsWith(".setupv1")) return;
  if (!message.member.roles.cache.has(process.env.MUAF_ROLE_ID))
    return message.reply("❌ Bu komutu sadece muaf rol kullanabilir.");

  try {
    // Kategori oluştur
    const category = await message.guild.channels.create({
      name: "AVENGERS",
      type: ChannelType.GuildCategory,
    });

    // Metin kanalı
    const textChannel = await message.guild.channels.create({
      name: "🍌avengers-special",
      type: ChannelType.GuildText,
      parent: category.id,
      permissionOverwrites: [
        { id: message.guild.id, allow: [PermissionsBitField.Flags.ViewChannel] },
      ],
    });

    // Sesli kanal
    const voiceChannel = await message.guild.channels.create({
      name: "🎤 Avengers Kanal Oluşturma",
      type: ChannelType.GuildVoice,
      parent: category.id,
      userLimit: 0,
      permissionOverwrites: [
        { id: message.guild.id, allow: [PermissionsBitField.Flags.Connect] },
      ],
    });

    // Embed mesaj
    const embed = new EmbedBuilder()
      .setColor("#000000") // siyah
      .setTitle("🏰 Avengers Special ")
      .setDescription(
        "Bu arayüz **özel sesli odaları yönetmek** için kullanılır.\n" +
        "Butonları kullanarak odanızı düzenleyebilirsiniz.\n\n" +
        "**BUTON AÇIKLAMALARI:**\n" +

        "🔒 **Odayı Kilitle** ➟  *Odaya kilit koyar*\n" +
        "🔓 **Kilidi Kaldır** ➟ *Oda kilidini kaldırır*\n" +
        "🔢 **Oda Sayısı** ➟ *Kaç kişilik olacağını belirler*\n" +
        "💭 **Oda Adı Değiştir** ➟ *Odanızın adını değiştirir*\n" +
        "👑 **Sahipliği Aktar** ➟ *Başka kullanıcıya sahipliği verir*\n" +
        "✅ **Oda İzinli** ➟ *Girebilecek ID ekler*\n" +
        "⛔ **Oda Yasaklı** ➟ *Giremeyecek ID ekler*\n\n" +
        "_Press the buttons below to use the ELYN_"
      )
      .setFooter({ text: "Avengers Special System by **Elyn**" });

    // Butonlar
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("lock").setLabel("Odayı Kilitle").setEmoji("🔒").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("unlock").setLabel("Kilidi Kaldır").setEmoji("🔓").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("limit").setLabel("Oda Sayısı").setEmoji("🔢").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("rename").setLabel("Oda Adı Değiştir").setEmoji("💭").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("transfer").setLabel("Sahipliği Aktar").setEmoji("👑").setStyle(ButtonStyle.Success)
    );

    const row2 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("allow").setLabel("Oda İzinli").setEmoji("✅").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId("block").setLabel("Oda Yasaklı").setEmoji("⛔").setStyle(ButtonStyle.Danger)
    );

    await textChannel.send({ embeds: [embed], components: [row, row2] });

    message.reply(`✅ Avengers Special sistemi kuruldu!\n📢 Sesli kanal: ${voiceChannel}\n💬 Metin kanalı: ${textChannel}`);
  } catch (err) {
    console.error("TempVoice setup hatası:", err);
    message.reply("❌ Kurulum sırasında bir hata oluştu.");
  }
});

// -------------------- Özel Oda Yönetimi --------------------
client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
  try {
    // Kullanıcı ses kanalına girdiğinde
    if (!oldState.channelId && newState.channelId) {
      const joinChannel = newState.channel;

      // Eğer ana kanalımıza girdiyse özel oda oluştur
      if (joinChannel.name.includes("Avengers Kanal Oluşturma")) {
        const user = newState.member;
        const guild = joinChannel.guild;

        const privateChannel = await guild.channels.create({
          name: `🔊 ${user.user.username}'s Room`,
          type: ChannelType.GuildVoice,
          parent: joinChannel.parentId,
          permissionOverwrites: [
            { id: user.id, allow: [PermissionsBitField.Flags.Connect, PermissionsBitField.Flags.ManageChannels] },
            { id: guild.id, deny: [PermissionsBitField.Flags.Connect] },
          ],
        });

        await user.voice.setChannel(privateChannel);
        tempVoiceData.set(user.id, privateChannel.id);
        specialVoiceChannels.add(privateChannel.id); // özel oda olarak ekle
      }
    }

    // Kullanıcı ses kanalından ayrıldığında
    if (oldState.channelId && oldState.channel) {
      const leftChannel = oldState.channel;

      // Sadece özel odalar için kontrol et
      if (!specialVoiceChannels.has(leftChannel.id)) return;

      if (leftChannel.members.size > 0) {
        const oldOwnerId = [...tempVoiceData.entries()].find(([uid, cid]) => cid === leftChannel.id)?.[0];

        // Sahip odadan çıktıysa yeni sahip belirle
        if (oldOwnerId && !leftChannel.members.has(oldOwnerId)) {
          const membersArray = Array.from(leftChannel.members.values());
          const newOwner = membersArray[Math.floor(Math.random() * membersArray.length)];

          tempVoiceData.delete(oldOwnerId);
          tempVoiceData.set(newOwner.id, leftChannel.id);

          // DM gönder
          newOwner.send(`👑 Artık **${leftChannel.name}** odasının yeni sahibisin!`).catch(() => {});

          console.log(`${leftChannel.name} odasının sahipliği ${newOwner.user.tag} kullanıcısına devredildi.`);
        }
      } else {
        // Oda boşsa sil
        await leftChannel.delete().catch(() => {});
        specialVoiceChannels.delete(leftChannel.id);
        const ownerId = [...tempVoiceData.entries()].find(([uid, cid]) => cid === leftChannel.id)?.[0];
        if (ownerId) tempVoiceData.delete(ownerId);
      }
    }
  } catch (err) {
    console.error("VoiceStateUpdate hatası:", err);
  }
});

// -------------------- Buton Etkileşimleri --------------------
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const userId = interaction.user.id;
  const channelId = tempVoiceData.get(userId);
  if (!channelId) return interaction.reply({ content: "❌ Önce bir özel odaya sahip olmalısın.", ephemeral: true });

  const channel = interaction.guild.channels.cache.get(channelId);
  if (!channel) return interaction.reply({ content: "❌ Odan bulunamadı.", ephemeral: true });

  const createModal = (id, title, label, placeholder) => {
    const modal = new ModalBuilder().setCustomId(id).setTitle(title);
    const input = new TextInputBuilder()
      .setCustomId("input")
      .setLabel(label)
      .setPlaceholder(placeholder)
      .setStyle(TextInputStyle.Short)
      .setRequired(true);
    modal.addComponents(new ActionRowBuilder().addComponents(input));
    return modal;
  };

  switch (interaction.customId) {
    case "lock":
      await channel.permissionOverwrites.edit(interaction.guild.id, { Connect: false });
      return interaction.reply({ content: "🔒 Oda kilitlendi.", ephemeral: true });

    case "unlock":
      await channel.permissionOverwrites.edit(interaction.guild.id, { Connect: true });
      return interaction.reply({ content: "🔓 Oda kilidi kaldırıldı.", ephemeral: true });

    case "limit":
      return interaction.showModal(createModal("limitModal", "Oda Kişi Sınırı", "Kişi Sayısı", "Örn: 7"));

    case "rename":
      return interaction.showModal(createModal("renameModal", "Oda Adı Değiştir", "Yeni Ad", "Örn: A V E N G E R S"));

    case "transfer":
      return interaction.showModal(createModal("transferModal", "Sahipliği Aktar", "Kullanıcı ID", "Örn: 11410702692204150825"));

    case "allow":
      return interaction.showModal(createModal("allowModal", "Oda İzinli Ekle", "Kullanıcı ID", "Örn: 11410702692204150825"));

    case "block":
      return interaction.showModal(createModal("blockModal", "Oda Yasaklı Ekle", "Kullanıcı ID", "Örn: 1410702692204150825"));
  }
});

// -------------------- Modal İşlemleri --------------------
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isModalSubmit()) return;

  const userId = interaction.user.id;
  const channelId = tempVoiceData.get(userId);
  const channel = interaction.guild.channels.cache.get(channelId);
  if (!channel) return interaction.reply({ content: "❌ Odan bulunamadı.", ephemeral: true });

  const value = interaction.fields.getTextInputValue("input");

  switch (interaction.customId) {
    case "limitModal":
      await channel.setUserLimit(Number(value));
      return interaction.reply({ content: `🔢 Oda limiti **${value}** kişi olarak ayarlandı.`, ephemeral: true });

    case "renameModal":
      await channel.setName(value);

      // Boşsa silme kontrolü sadece özel odalarda
      if (specialVoiceChannels.has(channel.id) && channel.members.size === 0) {
        await channel.delete().catch(() => {});
        specialVoiceChannels.delete(channel.id);
        const ownerId = [...tempVoiceData.entries()].find(([uid, cid]) => cid === channel.id)?.[0];
        if (ownerId) tempVoiceData.delete(ownerId);
        return interaction.reply({ content: `💭 Oda adı değiştirildi ama boş olduğu için silindi.`, ephemeral: true });
      }

      return interaction.reply({ content: `💭 Oda adı **${value}** olarak değiştirildi.`, ephemeral: true });

    case "transferModal":
      tempVoiceData.delete(userId);
      tempVoiceData.set(value, channel.id);
      return interaction.reply({ content: `👑 Sahiplik **<@${value}>** kullanıcısına aktarıldı.`, ephemeral: true });

    case "allowModal":
      await channel.permissionOverwrites.edit(value, { Connect: true });
      return interaction.reply({ content: `✅ <@${value}> artık odaya girebilir.`, ephemeral: true });

    case "blockModal":
      await channel.permissionOverwrites.edit(value, { Connect: false });
      return interaction.reply({ content: `⛔ <@${value}> artık odaya giremez.`, ephemeral: true });
  }
});

// Mesaj Silme

client.on(Events.MessageCreate, async (message) => {
  if (!message.guild || message.author.bot) return;
  if (!message.content.startsWith(".sil")) return;

  // Yetki kontrolü
  if (!message.member.permissions.has(PermissionFlagsBits.ManageMessages))
    return message.reply("❌ Bu komutu kullanmak için `Mesajları Yönet` yetkisine sahip olmalısın.");

  const args = message.content.split(" ");
  const amount = parseInt(args[1]);

  if (!amount || amount <= 0)
    return message.reply("❌ Lütfen silinecek mesaj sayısını doğru gir.");

  // Komutu kullanan mesajı da silebiliriz
  await message.delete().catch(() => {});

  try {
    const fetched = await message.channel.messages.fetch({ limit: amount });

    // Bulk delete 14 gün öncesi mesajları atlayacaktır
    const deletable = [];
    const oldMessages = [];

    fetched.forEach(msg => {
      const diff = Date.now() - msg.createdTimestamp;
      if (diff < 14 * 24 * 60 * 60 * 1000) deletable.push(msg); // 14 gün öncesi değilse bulk delete
      else oldMessages.push(msg); // 14 günden eski mesaj
    });

    // Bulk delete
    if (deletable.length > 0) {
      await message.channel.bulkDelete(deletable, true).catch(err => console.log(err));
    }

    // Tek tek sil 14 günden eski mesajları
    for (const msg of oldMessages) {
      await msg.delete().catch(() => {});
    }

    message.channel.send(`✅ ${amount} adet mesaj başarıyla silindi.`)
      .then(msg => setTimeout(() => msg.delete().catch(() => {}), 5000));
  } catch (err) {
    console.error("Mesaj silme hatası:", err);
    message.channel.send("❌ Mesajlar silinirken bir hata oluştu.");
  }
});

client.login(process.env.TOKEN);