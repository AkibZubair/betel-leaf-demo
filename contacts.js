// Add the four addresses between the quotation marks when the team is ready.
const emailByMember = {
    akib: "",
    erin: "",
    jihad: "",
    fahim: "",
};

for (const link of document.querySelectorAll("[data-contact]")) {
    const email = emailByMember[link.dataset.contact].trim();
    if (email) {
        link.href = "mailto:" + encodeURI(email);
        link.textContent = email;
        link.hidden = false;
    }
}
