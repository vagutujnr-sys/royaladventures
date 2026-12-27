export const contactDetails = {
  email: "adventures@royaladventurescayman.com",
  phone: "+1 (345) 323-6689",
  phoneLink: "+13453236689",
  location: "Grand Cayman, Cayman Islands",
  whatsappUrl: "https://wa.me/13453236689",
};

export const bookingWhatsappUrl = `${contactDetails.whatsappUrl}?text=${encodeURIComponent(
  "Hi Royal Adventures Cayman, I would like help booking gear.",
)}`;
